import { GENERATED, isVendored, SOURCE_FILE } from "../../lib/paths.js";
import { lineText } from "../../lib/text.js";
import type { Finding, Rule } from "../../types.js";

const RULE_ID = "obfuscated-code";
const MAX_PER_FILE = 3;
/** Longer lines are checked in overlapping windows so a hostile file can't stall a regex. */
const WINDOW = 20_000;

const CONFIG_FILE = /(^|\/)[^/.]+\.config\.\w+$/;

/** Base64 that starts with a common image, font or certificate header. */
const MEDIA_B64 = /^(iVBORw0KGgo|\/9j\/|R0lGOD|PHN2Zy|PD94bWwg|AAABAA|d09GR|d09GMg|T1RUTw|AAEAAAA|UklGR|SUQz|GkXfo|JVBERi0|MII)/;

/** Places where a string becomes running code. */
const EXEC_SINK =
  /\beval\s*\(|\(\s*0\s*,\s*eval\s*\)\s*\(|\bnew\s+\(?\s*Function\b|\bFunction\s*\.\s*constructor\b|(?<![.\w])Function\s*\(\s*['"`]|\.constructor\s*\(\s*['"`](?:require|return)|(?<![.\w])exec(Sync)?\s*\(|\bvm\.(runIn\w+|Script)\b|\bexec\s*\(\s*(compile|base64|zlib|marshal|codecs|bytes)|__import__\s*\(\s*['"]base64/;
/** The subset that evaluates language source, not shell commands. */
const EVAL_SINK = /\beval\s*\(|\(\s*0\s*,\s*eval\s*\)\s*\(|\bnew\s+\(?\s*Function\b|\bFunction\s*\.\s*constructor\b|(?<![.\w])exec\s*\(|\bvm\.(runIn\w+|Script)\b/;
const DECODE_OR_REMOTE =
  /\batob\s*\(|base64|fromCharCode|\\x[0-9a-f]{2}(\\x[0-9a-f]{2}){7}|\bunescape\s*\(|zlib\.|marshal\.loads|codecs\.decode|\bfetch\s*\(|\baxios\b|\bhttps?\.get\s*\(|\burlopen\s*\(|\brequests\.get\s*\(/i;
const B64_BLOB = /['"`]([A-Za-z0-9+/]{300,}={0,2})['"`]/;
/** A blob only matters if the file also decodes or evaluates something. */
const DECODER = /\batob\s*\(|b64decode|base64|Buffer\.from\s*\(|fromhex|unhexlify|\beval\s*\(|Function\s*\(|\bexec\s*\(|fromCharCode/;
/** Fingerprints of javascript-obfuscator and similar packers. */
const OBFUSCATOR_MARKS = /_0x[0-9a-f]{4,}|(\\x[0-9a-fA-F]{2}){20,}|String\.fromCharCode\(|\beval\(|\bFunction\(|\batob\(|\['\\x/;
const HEX_BLOB = /(\\x[0-9a-fA-F]{2}){60,}|['"`][0-9a-fA-F]{400,}['"`]/;
const COMMENT = /^\s*(\/\/|#|\*)/;

/**
 * Hidden code: payloads pushed off-screen with whitespace, huge encoded
 * blobs, and decoded or downloaded data passed to eval/exec.
 */
export const obfuscationRule: Rule = {
  id: RULE_ID,
  title: "Hidden or obfuscated code",
  description: "Finds code hidden off-screen, large encoded blobs, and eval/exec on decoded or downloaded data.",
  check(ctx) {
    const findings: Finding[] = [];
    for (const file of ctx.files) {
      if (!file.content || (!SOURCE_FILE.test(file.path) && !CONFIG_FILE.test(file.path))) continue;
      // Bundles and vendored code are dense by design, but nobody pushes code
      // off-screen by accident, so that one check runs everywhere.
      const offscreenOnly = isVendored(file.path) || GENERATED.test(file.path);
      findings.push(...checkFile(file.path, file.content, offscreenOnly, ctx.isFixture(file.path)));
    }
    return findings;
  },
};

function checkFile(path: string, content: string, offscreenOnly: boolean, isTest: boolean): Finding[] {
  const out: Finding[] = [];
  const lines = content.split("\n");
  const hasDecoder = !offscreenOnly && DECODER.test(content);
  // In a big bundle, tracing names only connects unrelated modules.
  const hasEval = !offscreenOnly && !isTest && content.length < 500_000 && EVAL_SINK.test(content) && DECODE_OR_REMOTE.test(content);

  for (let i = 0; i < lines.length && out.length < MAX_PER_FILE; i++) {
    const l = lines[i]!;
    const at = { ruleId: RULE_ID, trigger: "run" as const, file: path, line: i + 1 };

    const hidden = l.length > 160 ? offscreenCode(l) : undefined;
    if (hidden) {
      out.push({
        ...at,
        severity: "dangerous",
        title: "Code is hidden off the right edge of the screen",
        explanation:
          `Line ${i + 1} of ${path} has ${hidden.gap} spaces before more code, so the code is invisible unless you scroll far to the right. ` +
          "There is no legitimate reason to format code like this.",
        recommendation: "Do not run this project. Turn on word wrap to see the hidden code.",
        snippet: `…${hidden.code.slice(0, 160)}`,
      });
      continue;
    }
    if (offscreenOnly) continue;

    if (!isTest && !COMMENT.test(l) && hasSink(l)) {
      const nearby = l.length > 400 ? sinkNearDecoder(l) : DECODE_OR_REMOTE.test(lines.slice(Math.max(0, i - 2), i + 3).map((x) => x.slice(0, 400)).join("\n"));
      if (nearby || (hasEval && l.length < 2000 && argumentIsRemote(l, lines))) {
        out.push({
          ...at,
          severity: "dangerous",
          title: "Runs code that was decoded or downloaded",
          explanation: `${path} passes data that is decoded or fetched at runtime to eval/exec. That means the code that actually runs is not in the repo where you can read it.`,
          recommendation: "Do not run this project. This is how remote payloads are usually loaded.",
          snippet: lineText(content, i + 1),
        });
        continue;
      }
    }

    if (isTest || l.length < 300 || COMMENT.test(l)) continue;
    const b64 = hasDecoder ? l.match(B64_BLOB) : null;
    const b64Hit = b64 && new Set(b64[1]).size >= 4 && !MEDIA_B64.test(b64[1]!) && !/data:(image|font|application\/font)/.test(l);
    const hex = hasDecoder && !b64Hit ? l.match(HEX_BLOB) : null;
    if (b64Hit || (hex && /[a-fA-F]/.test(hex[0]))) {
      out.push({
        ...at,
        severity: "suspicious",
        title: "Large encoded blob in source code",
        explanation: `Line ${i + 1} of ${path} contains a long base64 or hex string. It may be an image or font, but it can also hide a payload.`,
        recommendation: "Decode it (without running it) to see what it is.",
        snippet: lineText(content, i + 1, 120),
      });
      continue;
    }

    if (l.length > 2000 && whitespaceRatio(l) < 0.05 && OBFUSCATOR_MARKS.test(l)) {
      out.push({
        ...at,
        severity: "suspicious",
        title: "Very long, dense line of code",
        explanation: `Line ${i + 1} of ${path} is ${l.length} characters with almost no spaces, which is typical of obfuscated or packed code in a file that should be hand-written.`,
        recommendation: "Format the file and read what this line does before running anything.",
        snippet: lineText(content, i + 1, 120),
      });
    }
  }
  return out;
}

/** Code after 150+ spaces or tabs. A hand-written scan, so it stays linear on hostile input. */
function offscreenCode(line: string): { gap: number; code: string } | undefined {
  let run = 0;
  let seenText = false;
  for (let i = 0; i < line.length; i++) {
    const c = line.charCodeAt(i);
    if (c === 32 || c === 9) {
      run++;
      continue;
    }
    if (run >= 150 && seenText) {
      const code = line.slice(i).trimEnd();
      if (code.length > 10 && looksLikeCode(code.slice(0, 2000))) return { gap: run, code };
    }
    if (c !== 13) seenText = true;
    run = 0;
  }
  return undefined;
}

/** The hidden part must look like a statement, not a run of ~~~ or a table border. */
function looksLikeCode(s: string): boolean {
  if (/^\s*(\/\/|#|\*|\/\*|<!--)/.test(s)) return false;
  return /[A-Za-z_$][\w$]*\s*(\(|=[^=]|\.[A-Za-z_$])/.test(s);
}

/**
 * Follow the variables passed to eval back through the file, so splitting
 * "download" and "run" across distant lines doesn't hide the connection.
 */
function argumentIsRemote(sinkLine: string, lines: string[]): boolean {
  const from = sinkLine.search(EVAL_SINK);
  if (from === -1) return false;
  let names = identifiers(withoutStrings(sinkLine.slice(from, from + 500)));
  const seen = new Set<string>();
  for (let depth = 0; depth < 3 && names.length; depth++) {
    const next: string[] = [];
    for (const name of names.slice(0, 8)) {
      if (seen.has(name)) continue;
      seen.add(name);
      const assigned = new RegExp(`(?:\\b(?:const|let|var)\\s+[{[]?[^=\\n]{0,200}|^\\s*|[;,({]\\s*)\\b${name.replace(/\$/g, "\\$")}\\b[^=\\n;]{0,100}(?<![=!<>])=(?![=>])(.*)|\\b${name.replace(/\$/g, "\\$")}\\)?\\s*=>`);
      lines.forEach((l, i) => {
        if (l.length > 2000 || !l.includes(name)) return;
        const m = assigned.exec(l);
        if (!m) return;
        const source = m[1] !== undefined ? `${m[1]}\n${lines[i + 1] ?? ""}` : l;
        if (DECODE_OR_REMOTE.test(source)) next.push("\0remote");
        else if (m[1]) next.push(...identifiers(withoutStrings(m[1])));
      });
      if (next.includes("\0remote")) return true;
    }
    names = next;
  }
  return false;
}

const KEYWORDS = new Set(["eval", "new", "Function", "constructor", "exec", "vm", "await", "return", "const", "let", "var", "this", "require", "global", "globalThis", "window", "undefined", "null", "true", "false", "function", "async", "catch", "then", "data", "err", "error", "e", "i", "console", "log"]);

function identifiers(code: string): string[] {
  return [...new Set(code.match(/[A-Za-z_$][\w$]*/g) ?? [])].filter((n) => !KEYWORDS.has(n) && n.length > 1);
}

const hasSink = (l: string) => windows(l).some((w) => EXEC_SINK.test(withoutStrings(w)));

/** On one very long line, only what stands right next to the sink counts. */
function sinkNearDecoder(l: string): boolean {
  const all = new RegExp(EXEC_SINK.source, "g");
  let checked = 0;
  for (let m = all.exec(l); m && checked < 200; m = all.exec(l), checked++) {
    if (DECODE_OR_REMOTE.test(l.slice(Math.max(0, m.index - 150), m.index + 300))) return true;
  }
  return false;
}

function windows(l: string): string[] {
  if (l.length <= WINDOW) return [l];
  const out: string[] = [];
  for (let i = 0; i < l.length; i += WINDOW - 200) out.push(l.slice(i, i + WINDOW));
  return out;
}

/**
 * Replace string literal contents so `eval()` mentioned in text doesn't count.
 * One pass over the text: a regex is quadratic on a line full of open quotes.
 */
function withoutStrings(s: string): string {
  let out = "";
  let from = 0;
  const unclosed = new Set<string>();
  for (let i = 0; i < s.length; i++) {
    const quote = s[i]!;
    if ((quote !== "'" && quote !== '"' && quote !== "`") || unclosed.has(quote)) continue;
    let end = i + 1;
    while (end < s.length && s[end] !== quote) end += s[end] === "\\" ? 2 : 1;
    if (end >= s.length) {
      unclosed.add(quote); // an apostrophe, or a string that never ends
      continue;
    }
    out += `${s.slice(from, i)}""`;
    from = end + 1;
    i = end;
  }
  return out + s.slice(from);
}

function whitespaceRatio(s: string): number {
  let ws = 0;
  for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) <= 32) ws++;
  return ws / s.length;
}

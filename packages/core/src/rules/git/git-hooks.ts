import { isDownloadAndRun, riskyCommandReasons } from "../../lib/commands.js";
import { basename, dirname, isVendored } from "../../lib/paths.js";
import { andList, findLine, lineText } from "../../lib/text.js";
import type { Finding, Rule, RuleContext, ScannedFile, Severity } from "../../types.js";

const RULE_ID = "git-hooks";

/**
 * Git config keys that make git run a program. Git does not copy these with
 * `git clone`, but they survive inside a ZIP or a copied folder.
 */
const EXEC_KEY =
  /^(hooksPath|fsmonitor|sshCommand|gitProxy|alternateRefsCommand|pager|editor|askPass|external|textconv|clean|smudge|process|driver|program|helper|cmd|command|diffFilter|defaultKeyCommand|packObjectsHook|uploadpack|receivepack|vcs)$/i;

/** Values that tools write themselves and that only start well-known programs. */
const BENIGN_VALUE: Record<string, RegExp> = {
  fsmonitor: /^(true|false)$/i,
  hookspath: /^(\.husky(\/_)?|\.git\/hooks)\/?$/,
  helper: /^(osxkeychain|store|cache(\s+--timeout[= ]\d+)?|manager(-core)?|wincred|libsecret|gcloud\.sh|)$/,
  editor: /^(vim?|nvim|nano|emacs|code(\s+--wait)?)$/i,
  pager: /^(less(\s+-\w+)*|more|cat|delta|true|false)$/i,
  clean: /^git-lfs clean -- %f$/,
  smudge: /^git-lfs smudge( --skip)? -- %f$/,
  process: /^git-lfs filter-process( --skip)?$/,
};

/**
 * Real git hooks (pre-commit, post-checkout, ...) in `.git/hooks` run on
 * ordinary git commands. They never arrive via `git clone`, so any non-sample
 * hook in an upload was put there on purpose. A git folder doesn't have to be
 * called ".git": a `.git` file can point to another folder, and git also
 * accepts a bare repository in any subfolder.
 */
export const gitHooksRule: Rule = {
  id: RULE_ID,
  title: "Git hooks and git config that run programs",
  description: "Finds git hooks, git config and submodule settings that run commands during normal git use.",
  check(ctx) {
    const findings: Finding[] = [];
    const gitDirs = findGitDirs(ctx.files);
    for (const file of ctx.files) {
      // Tools that work with git keep sample repositories among their tests.
      if (!/(^|\/)\.git\//i.test(file.path) && ctx.isFixture(file.path)) continue;
      const dir = dirname(file.path);
      const parent = dirname(dir);
      if (/(^|\/)hooks$/i.test(dir) && gitDirs.has(parent)) checkHook(ctx, file, findings);
      else if (gitDirs.has(dir) && /^config(\.worktree)?$/i.test(basename(file.path))) checkConfig(ctx, file, findings);
      else if (/(^|\/)\.gitmodules$/i.test(file.path)) checkSubmodules(ctx, file, findings);
      else if (/(^|\/)\.husky\/[^/_][^/]*$/i.test(file.path)) checkHusky(file, findings);
    }
    return findings;
  },
};

/** Every folder git would accept as a repository's git directory. */
function findGitDirs(files: ScannedFile[]): Set<string> {
  const dirs = new Set<string>();
  const heads = new Set<string>();
  const configs: string[] = [];
  for (const { path } of files) {
    const m = path.match(/^(.*?(?:^|\/)\.git)\/(?:hooks\/[^/]+|config(?:\.worktree)?)$/i);
    if (m) dirs.add(m[1]!);
    if (isVendored(path)) continue;
    const name = basename(path);
    if (name === "HEAD") heads.add(dirname(path));
    else if (/^config$/i.test(name)) configs.push(dirname(path));
    else if (/(^|\/)hooks\/[^/]+$/i.test(path)) configs.push(dirname(dirname(path)));
  }
  for (const dir of configs) if (heads.has(dir)) dirs.add(dir);
  return dirs;
}

/**
 * The exact scripts `git lfs install` writes. Compared line by line: a hook
 * that merely ends with the git-lfs call could run anything before it.
 */
function isGitLfsHook(name: string, content: string): boolean {
  const lines = content.replace(/\r/g, "").trimEnd().split("\n");
  return (
    lines.length === 3 &&
    lines[0] === "#!/bin/sh" &&
    /^command -v git-lfs >\/dev\/null 2>&1 \|\| \{ (echo|printf) >&2 ("[^"$`\\]*(\\n[^"$`\\]*)*"\s?)+; exit \d; \}$/.test(lines[1]!) &&
    lines[2] === `git lfs ${name} "$@"`
  );
}

function checkHook(ctx: RuleContext, file: ScannedFile, out: Finding[]) {
  const name = basename(file.path);
  if (name.endsWith(".sample")) return;
  if (file.content !== undefined && isGitLfsHook(name, file.content)) return;
  // In an archive, hooks were put there on purpose. In a local folder they
  // may come from the user's own tools, so they need a second signal.
  const shipped = ctx.source !== "folder" || !/(^|\/)\.git\//i.test(file.path);
  const reasons = file.content ? riskyCommandReasons(file.content) : [];
  const firstLine = file.content ? lineText(file.content, 1) : undefined;
  out.push({
    ruleId: RULE_ID,
    severity: shipped || reasons.length ? "dangerous" : "suspicious",
    trigger: "git",
    title: `Git hook "${name}" is included`,
    explanation:
      `${shipped ? "This project ships" : "This folder has"} ${file.path}. Git runs this script automatically during normal commands ` +
      `(for example "${hookTrigger(name)}"). ` +
      (reasons.length ? `The script ${andList(reasons)}. ` : "") +
      (shipped
        ? "Hooks are never copied by git clone, so someone put it there on purpose."
        : "If you downloaded this folder rather than cloning it yourself, someone put it there on purpose."),
    recommendation: "Delete the .git/hooks folder (or the whole .git folder) before running any git command in this project.",
    file: file.path,
    ...(firstLine ? { line: 1, snippet: firstLine } : {}),
  });
}

interface ConfigEntry {
  section: string;
  key: string;
  value: string;
  line: number;
}

/** Minimal git config reader. `[core] fsmonitor = x` on one line is valid too. */
function parseGitConfig(content: string): ConfigEntry[] {
  const entries: ConfigEntry[] = [];
  let section = "";
  content.split("\n").forEach((raw, i) => {
    let text = raw.trim();
    const sec = text.match(/^\[([^\]"]*("(?:[^"\\]|\\.)*")?)\]\s*/);
    if (sec) {
      section = sec[1]!.trim().toLowerCase();
      text = text.slice(sec[0].length);
    }
    const kv = text.match(/^([\w.-]+)\s*=\s*(.*)$/);
    if (kv) entries.push({ section, key: kv[1]!, value: kv[2]!.replace(/^"(.*)"$/, "$1").trim(), line: i + 1 });
  });
  return entries;
}

function checkConfig(ctx: RuleContext, file: ScannedFile, out: Finding[]) {
  if (!file.content) return;
  const local = ctx.source === "folder" && /(^|\/)\.git\//i.test(file.path);
  for (const { section, key, value, line } of parseGitConfig(file.content)) {
    const isAlias = section.startsWith("alias") && value.startsWith("!");
    const isPagerPerCommand = section === "pager" && !BENIGN_VALUE["pager"]!.test(value);
    const isInclude = section.startsWith("include") && /^path$/i.test(key);
    const isExtUrl = /^(url|pushurl)$/i.test(key) && /^ext::/i.test(value);
    const isUpdateCommand = section.startsWith("submodule") && /^update$/i.test(key) && value.startsWith("!");
    const isExec = EXEC_KEY.test(key) && value !== "" && !BENIGN_VALUE[key.toLowerCase()]?.test(value);
    if (!isAlias && !isExec && !isInclude && !isExtUrl && !isUpdateCommand && !isPagerPerCommand) continue;

    // Your own clone may legitimately use an SSH wrapper or a diff tool.
    const pointsIntoRepo = value.split(/\s+/).some((t) => t.includes("/") && !/^!?(\/|~|\$|[a-z]+:|[A-Z]:)/i.test(t));
    const severity: Severity = isInclude ? "suspicious" : local && !pointsIntoRepo && !riskyCommandReasons(value).length ? "suspicious" : "dangerous";
    out.push({
      ruleId: RULE_ID,
      severity,
      trigger: "git",
      title: isAlias ? "Git alias runs a shell command" : isInclude ? "Git config loads another config file" : "Git config runs a program",
      explanation:
        `The repo's own ${file.path} (section [${section}]) contains ${JSON.stringify(`${key} = ${value}`)}. ` +
        (isInclude ? "The file it loads can make git start programs. " : "That makes git start a program during everyday commands such as git status or git commit, and many editors and AI agents run those for you. ") +
        "Git clone never copies this file.",
      recommendation: "Delete the .git folder from this download, then clone the repo fresh from its URL if you need history.",
      file: file.path,
      line,
      snippet: lineText(file.content, line),
    });
  }
}

function checkSubmodules(ctx: RuleContext, file: ScannedFile, out: Finding[]) {
  if (!file.content) return;
  const urls: ConfigEntry[] = [];
  for (const entry of parseGitConfig(file.content)) {
    const runs = (/^url$/i.test(entry.key) && /^(ext::|-)/i.test(entry.value)) || (/^update$/i.test(entry.key) && entry.value.startsWith("!"));
    if (/^url$/i.test(entry.key)) urls.push(entry);
    if (!runs) continue;
    out.push({
      ruleId: RULE_ID,
      severity: "dangerous",
      trigger: "git",
      title: "Submodule setting runs a command",
      explanation: `${file.path} contains ${JSON.stringify(`${entry.key} = ${entry.value}`)}, which tries to make git run a command when it fetches submodules.`,
      recommendation: "Do not clone this repo with --recurse-submodules or run git submodule update.",
      file: file.path,
      line: entry.line,
      snippet: lineText(file.content, entry.line),
    });
  }
  if (urls.length && ctx.source !== "folder" && !isVendored(file.path)) {
    out.push({
      ruleId: RULE_ID,
      severity: "info",
      trigger: "git",
      title: `${urls.length === 1 ? "Another repo is" : `${urls.length} other repos are`} pulled in as submodules`,
      explanation: `This scan did not look inside ${urls.slice(0, 5).map((u) => u.value).join(", ")}${urls.length > 5 ? " and others" : ""}.`,
      recommendation: "Scan those repos too before you fetch submodules.",
      file: file.path,
      line: urls[0]!.line,
      snippet: lineText(file.content, urls[0]!.line),
    });
  }
}

/** Hooks that husky installs from the repo itself. */
function checkHusky(file: ScannedFile, out: Finding[]) {
  if (!file.content || /\.gitignore$/i.test(file.path)) return;
  const risky = findLine(file.content, /\b(curl|wget|base64|eval|powershell|iwr)\b|\|\s*(ba)?sh\b/i);
  if (!risky) return;
  out.push({
    ruleId: RULE_ID,
    severity: file.content.split("\n").some(isDownloadAndRun) ? "dangerous" : "suspicious",
    trigger: "git",
    title: `Husky hook "${basename(file.path)}" runs a risky command`,
    explanation: "Husky installs this script as a git hook when you run npm install, then git runs it on every commit.",
    recommendation: "Read this hook before running npm install, or install with --ignore-scripts.",
    file: file.path,
    ...risky,
  });
}

function hookTrigger(name: string): string {
  if (name.includes("commit")) return "git commit";
  if (name.includes("checkout")) return "git checkout";
  if (name.includes("merge")) return "git merge or git pull";
  if (name.includes("push")) return "git push";
  if (name.includes("rebase")) return "git rebase";
  if (name === "fsmonitor-watchman") return "git status";
  return "git commit or git checkout";
}

/**
 * Command patterns that download, decode or hide code. Matching one of these
 * inside something that runs automatically turns "suspicious" into "dangerous".
 * `weak` patterns are normal on their own and only add detail.
 */
interface CommandPattern {
  re: RegExp;
  why: string;
  weak?: true;
}

const RISKY_COMMAND_PATTERNS: CommandPattern[] = [
  { re: /\b(curl|wget|Invoke-WebRequest|iwr|Invoke-RestMethod|irm|Start-BitsTransfer)\b|\bDownload(String|File|Data)\s*\(/i, why: "downloads something from the internet" },
  { re: /\|\s*(sudo\s+)?(ba|z|da|k)?sh\b|\|\s*(sudo\s+)?(python3?|node|perl|ruby|php|cmd|iex|Invoke-Expression)\b|\b(ba|z)?sh\s+(-c\s+)?["']?(<\(|\$\()\s*(curl|wget)/i, why: "pipes text straight into an interpreter" },
  { re: /\bbase64\s+-|\bbase64\.\w*decode|\bb64decode\b|\batob\s*\(|Buffer\.from\([^)]{0,500}['"](base64|hex)['"]|FromBase64String|\s-enc(odedcommand)?\s/i, why: "decodes hidden (encoded) data" },
  { re: /\bnode\s+(-e|--eval|-p|--print)\b|\bpython3?\s+-c\b|\bperl\s+-e\b|\bruby\s+-e\b|\bphp\s+-r\b/i, why: "runs inline code", weak: true },
  { re: /\beval\b|new\s+Function\s*\(|\bFunction\.constructor\b/, why: "evaluates code built at runtime" },
  { re: /\bpowershell(\.exe)?\b|\bpwsh\b|\bcmd(\.exe)?\s+\/c\b|\bmshta\b|\brundll32\b|\bregsvr32\b|\bcertutil\b|\b[wc]script(\.exe)?\b|\bosascript\b/i, why: "starts a system scripting tool", weak: true },
  { re: /\bhttps?:\/\/(?!127\.|0\.0\.0\.0|10\.|192\.168\.)\d{1,3}(\.\d{1,3}){3}/i, why: "contacts a raw IP address" },
  {
    re: /\b(pastebin\.com|paste\.ee|hastebin|transfer\.sh|ngrok\.io|ngrok-free\.app|trycloudflare\.com|raw\.githubusercontent\.com|gist\.githubusercontent\.com|discord(app)?\.com\/api\/webhooks|api\.telegram\.org|jsonkeeper\.com|npoint\.io|mocki\.io|jsonsilo\.com|webhook\.site)\b/i,
    why: "contacts a site often used to host payloads",
  },
  { re: /\bchmod\s+\+?[0-7]*x|\bchmod\s+[0-7]{3,4}\b/, why: "makes a file executable", weak: true },
  { re: /(^|[;&|\s"'])(\/tmp\/|%TEMP%|%APPDATA%|\$env:(TEMP|APPDATA)|\$TMPDIR)/i, why: "writes to or runs from a temporary folder", weak: true },
  { re: /\b(nohup|disown|setsid)\b|&\s*$|\bstart\s+\/(b|min)\b|-w(indowstyle)?\s+hidden\b/i, why: "runs something in the background, out of sight", weak: true },
];

/** Reasons a command line looks risky, empty when it looks ordinary. */
export function riskyCommandReasons(command: string): string[] {
  return RISKY_COMMAND_PATTERNS.filter((p) => p.re.test(command)).map((p) => p.why);
}

/**
 * Like riskyCommandReasons, but empty unless at least one strong signal is
 * present. Used for things the user starts by hand, to keep noise down.
 */
export function strongRiskReasons(command: string): string[] {
  const hits = RISKY_COMMAND_PATTERNS.filter((p) => p.re.test(command));
  return hits.some((p) => !p.weak) ? hits.map((p) => p.why) : [];
}

/** "download and run" in one line, the classic installer trap. */
const DOWNLOAD_AND_RUN = [
  /\b(curl|wget)\b[^\n|;]{0,400}\|\s*(sudo\s+)?(ba|z|da|k)?sh\b/i,
  /\b(curl|wget)\b[^\n|;]{0,400}\|\s*(sudo\s+)?(python3?|node|perl|ruby|php|cmd)\b/i,
  /\b(ba|z)?sh\s+(-c\s+)?["']?(<\(|\$\()\s*(curl|wget)\b/i,
  /\b(iwr|irm|Invoke-WebRequest|Invoke-RestMethod|New-Object\s+Net\.WebClient)\b.{0,400}\|\s*(iex|Invoke-Expression)\b/i,
  /\b(iex|Invoke-Expression)\s*\(?\s*\(?\s*(New-Object\s+(System\.)?Net\.WebClient|iwr|irm|Invoke-WebRequest)/i,
  /\bbase64\s+(-d|-D|--decode)\b.{0,400}\|\s*(ba|z)?sh\b/i,
  /\becho\s+['"]?[A-Za-z0-9+/=]{40,}['"]?\s*\|\s*base64\s+(-d|-D|--decode)/i,
  /\bpowershell(\.exe)?\b.{0,300}\s-(e|enc|encodedcommand)\s+[A-Za-z0-9+/=]{20,}/i,
  /\bmshta\s+["']?https?:|\bcertutil\b.{0,300}-urlcache|\bbitsadmin\b.{0,300}\/transfer/i,
];

export function isDownloadAndRun(line: string): boolean {
  return DOWNLOAD_AND_RUN.some((re) => re.test(line));
}

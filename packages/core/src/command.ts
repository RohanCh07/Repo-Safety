import { isDownloadAndRun, riskyCommandReasons } from "./lib/commands.js";
import type { Verdict } from "./types.js";

/** Signals that only matter for commands a stranger asks you to paste. */
const PASTE_SIGNALS: { re: RegExp; why: string; severe?: true }[] = [
  { re: /\bcurl\b[^|;\n]{0,500}\s(-\w*k\w*|--insecure)\b|\bwget\b[^|;\n]{0,500}--no-check-certificate/i, why: "turns off the check that the download comes from the real server" },
  { re: /\bExpand-Archive\b|\bunzip\b|\btar\s+-?x/i, why: "unpacks an archive" },
  { re: /\bExecutionPolicy\s+Bypass\b|-ep\s+bypass\b|\bSet-ExecutionPolicy\b/i, why: "switches off a Windows script protection", severe: true },
  { re: /\bxattr\s+(-\w+\s+)*(-d|-c|-cr|-rd)\b|\bspctl\s+--master-disable\b/i, why: "removes the macOS warning about downloaded apps", severe: true },
  { re: /\bAdd-MpPreference\b|\bSet-MpPreference\b|\bDisableRealtimeMonitoring\b/i, why: "switches off Windows antivirus", severe: true },
  { re: /\b(crontab|schtasks|launchctl\s+load|systemctl\s+enable)\b|CurrentVersion\\Run\b|\.(bashrc|zshrc|profile)\b/i, why: "makes something start again after a restart", severe: true },
  { re: /\bsudo\b|\bRunAs\b/i, why: "asks for administrator rights" },
  { re: /\bosascript\b.*\b(password|display dialog)\b/i, why: "shows a fake password window", severe: true },
  { re: /\b(npx|pnpm\s+dlx|yarn\s+dlx|bunx|uvx|pipx\s+run)\s+(-\S+\s+)*[\w@]/i, why: "downloads a package and runs it straight away" },
  { re: /\b(npm|pnpm|yarn|bun)\s+(i|install|add)\s+(-\S+\s+)*(https?:|git\+|github:|\.\/)/i, why: "installs a package that is not from the npm registry" },
  { re: /\bpip3?\s+install\b[^|;\n]{0,300}(--(extra-)?index-url|git\+|https?:)/i, why: "installs a package that is not from PyPI" },
];

const STARTS_SOMETHING =
  /(&&|;|\|\|?|\n)\s*(sudo\s+)?(\.\/|\/tmp\/|~\/|["']?(%\w+%|\$env:\w+|\$TMPDIR|\$HOME)|(ba|z)?sh\s|bash\b|node\s|python3?\s|start\s|open\s|chmod\s|[wc]script|powershell|cmd\b|msiexec|rundll32|Start-Process|iex\b|&\s*["'])/i;

export interface CommandReport {
  command: string;
  verdict: Verdict;
  summary: string;
  /** Plain-English list of what the command does that deserves attention. */
  reasons: string[];
}

export const MAX_COMMAND_LENGTH = 10_000;

/**
 * Explain a terminal command before it is pasted. Fake interview sites ask
 * candidates to "fix the camera" by pasting a one-liner that downloads and
 * starts malware. The command is only read, never run.
 */
export function checkCommand(input: string): CommandReport {
  const command = input.slice(0, MAX_COMMAND_LENGTH).trim();
  const paste = PASTE_SIGNALS.filter((s) => s.re.test(command));
  const reasons = [...new Set([...riskyCommandReasons(command), ...paste.map((s) => s.why)])];
  const downloads = reasons.some((r) => r.startsWith("downloads"));
  const dangerous = isDownloadAndRun(command) || paste.some((s) => s.severe) || (downloads && STARTS_SOMETHING.test(command)) || reasons.includes("decodes hidden (encoded) data");

  const verdict: Verdict = dangerous ? "dangerous" : reasons.length ? "suspicious" : "clear";
  const summary = {
    dangerous: "Do not paste this. It fetches or unlocks something and starts it before you can see what it is.",
    suspicious: "Check this before you paste it. It does something that is normal in some guides and also common in scams.",
    clear: "Nothing in this command matches a known trick. Only run it if you know what it is for.",
  }[verdict];
  return { command, verdict, summary, reasons };
}

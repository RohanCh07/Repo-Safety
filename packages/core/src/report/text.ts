import type { Finding, ScanReport, Severity, Verdict } from "../types.js";
import type { CommandReport } from "../command.js";
import { VERDICT_LABEL } from "./index.js";

const COLORS = { red: "\x1b[31m", yellow: "\x1b[33m", green: "\x1b[32m", dim: "\x1b[2m", bold: "\x1b[1m", reset: "\x1b[0m" };
type Color = keyof typeof COLORS;

const SEVERITY_COLOR: Record<Severity, Color> = { dangerous: "red", suspicious: "yellow", info: "dim" };
const VERDICT_COLOR: Record<Verdict, Color> = { dangerous: "red", suspicious: "yellow", clear: "green" };

/**
 * Repo content is printed to a terminal, so control characters are removed:
 * escape sequences in a file name could otherwise rewrite the verdict.
 */
export function stripControl(s: string): string {
  // oxlint-disable-next-line no-control-regex
  return s.replace(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g, "");
}

const painter = (color?: boolean) => (code: Color, s: string) => (color ? `${COLORS[code]}${s}${COLORS.reset}` : s);

/** Human-readable report for terminals. */
export function formatText(report: ScanReport, opts: { color?: boolean } = {}): string {
  const c = painter(opts.color);
  const out: string[] = [];
  out.push(c("bold", `Repo-Safety scan: ${stripControl(report.target)}`));
  out.push(`${c(VERDICT_COLOR[report.verdict], c("bold", VERDICT_LABEL[report.verdict].toUpperCase()))}${report.verdict === "clear" ? "" : `  (risk score ${report.score}/100)`}`);
  out.push(report.summary, "");

  if (report.timeline.length) {
    out.push(c("bold", "What would set it off"));
    for (const t of report.timeline) {
      out.push(`  ${c(SEVERITY_COLOR[t.severity], t.severity === "dangerous" ? "✖" : "!")} ${t.action}: ${t.count} ${t.count === 1 ? "finding" : "findings"}`);
    }
    out.push("");
  }

  report.findings.forEach((f, i) => {
    out.push(`${i + 1}. ${c(SEVERITY_COLOR[f.severity], `[${f.severity.toUpperCase()}]`)} ${c("bold", f.title)}`);
    if (f.file) out.push(`   ${c("dim", stripControl(location(f)))}`);
    if (f.snippet) out.push(`   ${c("dim", "│")} ${stripControl(f.snippet)}`);
    out.push(`   ${stripControl(f.explanation)}`);
    if (f.recommendation) out.push(`   ${c("bold", "What to do:")} ${f.recommendation}`);
    out.push("");
  });

  const s = report.stats;
  out.push(
    c(
      "dim",
      `Checked ${s.filesRead} of ${s.filesSeen} files in ${s.durationMs} ms` +
        (s.skippedLarge ? `, ${s.skippedLarge} too large to read` : "") +
        (s.skippedBinary ? `, ${s.skippedBinary} binary` : "") +
        ".",
    ),
  );
  out.push(c("dim", report.disclaimer));
  return out.join("\n");
}

export function formatCommandText(r: CommandReport, opts: { color?: boolean } = {}): string {
  const c = painter(opts.color);
  const label = r.verdict === "clear" ? "NOTHING SUSPICIOUS FOUND" : r.verdict.toUpperCase();
  return [c(VERDICT_COLOR[r.verdict], c("bold", label)), r.summary, ...(r.reasons.length ? ["", "This command:", ...r.reasons.map((x) => `  - ${x}`)] : [])].join("\n");
}

export function location(f: Finding): string {
  return f.line ? `${f.file}:${f.line}` : f.file;
}

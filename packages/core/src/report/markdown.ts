import type { ScanReport } from "../types.js";
import { VERDICT_LABEL } from "./index.js";
import { location, stripControl } from "./text.js";

/** Repo content must not be able to add links, images, HTML or mentions to the page it lands on. */
const plain = (s: string) => stripControl(s).replace(/[\r\n]+/g, " ").replace(/([\\`*_{}[\]()#+!|<>~@])/g, "\\$1");
const code = (s: string) => {
  const text = stripControl(s).replace(/[\r\n]+/g, " ");
  const fence = "`".repeat(Math.max(0, ...(text.match(/`+/g) ?? []).map((m) => m.length)) + 1);
  return `${fence} ${text} ${fence}`;
};

/** Report for pull request comments and CI job summaries. */
export function formatMarkdown(report: ScanReport): string {
  const out = [`## Repo-Safety: ${VERDICT_LABEL[report.verdict]}`, "", report.summary, ""];
  if (report.timeline.length) {
    out.push("| If you... | Result |", "|---|---|");
    for (const t of report.timeline) out.push(`| ${t.action} | ${t.severity === "dangerous" ? "Dangerous" : "Suspicious"} (${t.count}) |`);
    out.push("");
  }
  for (const f of report.findings.slice(0, 30)) {
    out.push(`### ${f.severity === "dangerous" ? "Dangerous" : f.severity === "suspicious" ? "Suspicious" : "Note"}: ${plain(f.title)}`, "");
    if (f.file) out.push(f.url ? `[${plain(location(f))}](${f.url.replace(/[()]/g, encodeURIComponent)})` : code(location(f)), "");
    if (f.snippet) out.push(code(f.snippet), "");
    out.push(plain(f.explanation), "");
    if (f.recommendation) out.push(`**What to do:** ${plain(f.recommendation)}`, "");
  }
  if (report.findings.length > 30) out.push(`...and ${report.findings.length - 30} more.`, "");
  out.push(`<sub>${report.disclaimer}</sub>`);
  return out.join("\n");
}

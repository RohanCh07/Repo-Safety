import { countBySeverity, riskScore, sortFindings, verdictFor } from "../scoring/index.js";
import type { Finding, RepoOrigin, ScanReport, ScanStats, SourceKind, Verdict } from "../types.js";
import { VERSION } from "../version.js";
import { sourceUrl } from "./links.js";
import { buildTimeline } from "./timeline.js";

export const DISCLAIMER =
  "This scan looks for known traps without running any code. It lowers your risk but cannot prove a repository is harmless. " +
  "When in doubt, open untrusted code only in a disposable sandbox.";

/** What each verdict is called in every surface. Never "safe". */
export const VERDICT_LABEL: Record<Verdict, string> = {
  clear: "No known traps found",
  suspicious: "Suspicious",
  dangerous: "Dangerous",
};

export interface ReportInput {
  target: string;
  source: SourceKind;
  findings: Finding[];
  stats: ScanStats;
  origin?: RepoOrigin;
}

export function buildReport({ target, source, findings, stats, origin }: ReportInput): ScanReport {
  const sorted = sortFindings(findings).map((f) => {
    const url = origin && f.file ? sourceUrl(origin, f.file, f.line) : undefined;
    return url ? { ...f, url } : f;
  });
  const verdict = verdictFor(sorted);
  const counts = countBySeverity(sorted);
  return {
    tool: { name: "repo-safety", version: VERSION },
    target,
    source,
    ...(origin ? { origin } : {}),
    verdict,
    score: riskScore(sorted),
    summary: summarize(verdict, counts.dangerous, counts.suspicious),
    timeline: buildTimeline(sorted),
    findings: sorted,
    counts,
    stats,
    disclaimer: DISCLAIMER,
  };
}

function summarize(verdict: Verdict, dangerous: number, suspicious: number): string {
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  switch (verdict) {
    case "dangerous":
      return (
        `Found ${plural(dangerous, "trap")} that can run code on your computer` +
        (suspicious ? ` and ${plural(suspicious, "other item")} worth checking` : "") +
        ". Do not open or install this project on your own machine."
      );
    case "suspicious":
      return `Found ${plural(suspicious, "item")} worth checking before you open or install this project.`;
    default:
      return "None of the known traps are in this project. Still read the code before you run it.";
  }
}

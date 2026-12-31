import type { CommandReport, Finding, ScanReport, Severity, Verdict } from "@repo-safety/core";

// Everything here is plain data in and out, so it can be tested without VS Code.

export interface DiagnosticSpec {
  file: string;
  /** 0-based line. */
  line: number;
  level: "error" | "warning" | "information";
  message: string;
  code: string;
}

export interface Notice {
  kind: "error" | "warning" | "info";
  message: string;
}

export type ScanMode = "new" | "always" | "never";

/**
 * Trust alone can't decide when to scan. Trusting a parent folder also trusts
 * every repo cloned into it later, and Cursor ships with Workspace Trust
 * turned off. So a folder is also scanned the first time it is opened.
 */
export function shouldScanOnOpen(mode: ScanMode, trusted: boolean, scannedBefore: boolean): boolean {
  if (mode === "never") return false;
  return mode === "always" || !trusted || !scannedBefore;
}

const LEVEL: Record<Severity, DiagnosticSpec["level"]> = { dangerous: "error", suspicious: "warning", info: "information" };

export function toDiagnosticSpecs(report: ScanReport): DiagnosticSpec[] {
  return report.findings
    .filter((f) => f.file)
    .map((f: Finding) => ({
      file: f.file,
      line: Math.max(0, (f.line ?? 1) - 1),
      level: LEVEL[f.severity],
      message: `${f.title}. ${f.explanation}${f.recommendation ? `\nWhat to do: ${f.recommendation}` : ""}`,
      code: f.ruleId,
    }));
}

export function statusText(verdict: Verdict | "scanning" | "error"): { text: string; tooltip: string } {
  switch (verdict) {
    case "dangerous":
      return { text: "$(error) Repo-Safety: Dangerous", tooltip: "Traps found that can run code on your computer. Click for the report." };
    case "suspicious":
      return { text: "$(warning) Repo-Safety: Suspicious", tooltip: "Items worth checking before you trust or install this project. Click for the report." };
    case "clear":
      return { text: "$(shield) Repo-Safety: No known traps", tooltip: "No known traps found. This lowers risk but can't guarantee safety." };
    case "scanning":
      return { text: "$(sync~spin) Repo-Safety: Scanning…", tooltip: "Checking this folder without running any of its code." };
    case "error":
      return { text: "$(circle-slash) Repo-Safety: Scan failed", tooltip: "The scan could not finish. Click to see why." };
  }
}

export type Place = "trusted" | "restricted" | "outside";

/** What to tell the user after a scan. */
export function notice(report: ScanReport, place: Place): Notice {
  const n = report.counts.dangerous;
  if (report.verdict === "dangerous") {
    const found = `Repo-Safety found ${n} trap${n === 1 ? "" : "s"} that can run code on your computer`;
    const first = report.timeline.find((t) => t.severity === "dangerous");
    const when = first ? ` (${first.action.toLowerCase()})` : "";
    const advice = {
      trusted: "This folder is trusted, so something may already have run. Close it and read the report.",
      restricted: "Do NOT trust this folder.",
      outside: "Do not open or install this project.",
    }[place];
    return { kind: "error", message: `${found}${when}. ${advice}` };
  }
  if (report.verdict === "suspicious") {
    const s = report.counts.suspicious;
    return { kind: "warning", message: `Repo-Safety found ${s} item${s === 1 ? "" : "s"} worth checking before you trust or install this project.` };
  }
  return { kind: "info", message: "Repo-Safety: no known traps found. This lowers risk but can't guarantee safety." };
}

export function commandNotice(report: CommandReport): Notice {
  const kind = { dangerous: "error", suspicious: "warning", clear: "info" } as const;
  const why = report.reasons.length ? ` It ${report.reasons.join("; it ")}.` : "";
  return { kind: kind[report.verdict], message: `${report.summary}${why}` };
}

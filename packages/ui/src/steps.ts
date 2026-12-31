import type { ScanReport, Severity, Trigger } from "@repo-safety/core";

/** The everyday steps, in the order people do them. */
export const STEPS: { trigger: Trigger; short: string; long: string }[] = [
  { trigger: "open", short: "Open the folder", long: "Open the folder in an editor" },
  { trigger: "agent", short: "Start an AI agent", long: "Start an AI coding agent in it" },
  { trigger: "git", short: "Use git", long: "Use git" },
  { trigger: "install", short: "Install packages", long: "Install the packages" },
  { trigger: "build", short: "Build it", long: "Run its build or setup scripts" },
  { trigger: "run", short: "Run it", long: "Start the app or its tests" },
];

/** What one step would set off. No `severity` means nothing was found. */
export interface Step {
  trigger: Trigger;
  severity?: Exclude<Severity, "info">;
  count: number;
  /** File of the worst finding. */
  file?: string;
}

/** The six steps of a report, small enough to keep in the browser's session storage. */
export function stepsOf(report: Pick<ScanReport, "timeline" | "findings">): Step[] {
  return STEPS.map(({ trigger }) => {
    const hit = report.timeline.find((t) => t.trigger === trigger);
    if (!hit || hit.severity === "info") return { trigger, count: 0 };
    // Count only the worst kind, so that a trap and a warning don't read as two traps.
    const worst = report.findings.filter((f) => f.trigger === trigger && f.severity === hit.severity);
    const file = worst[0]?.file;
    return { trigger, severity: hit.severity, count: worst.length || hit.count, ...(file ? { file } : {}) };
  });
}

/** A path cut down to what fits in a narrow panel, keeping the end, which says the most. */
export function shortPath(path: string, max = 20): string {
  if (path.length <= max) return path;
  const name = path.slice(path.lastIndexOf("/") + 1);
  if (name.length + 2 <= max) return `…/${name}`;
  return `…${name.slice(1 - max)}`;
}

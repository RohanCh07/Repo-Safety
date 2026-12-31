import type { Finding, Severity, TimelineEntry, Trigger } from "../types.js";

/** Everyday actions, in the order a developer does them with a new project. */
export const TRIGGERS: Record<Trigger, { action: string; when: string }> = {
  open: { action: "Open the folder in an editor", when: "when you open the folder" },
  agent: { action: "Start an AI coding agent in it", when: "when an AI coding agent starts" },
  git: { action: "Run any git command", when: "when you use git" },
  install: { action: "Install the dependencies", when: "when you install dependencies" },
  build: { action: "Run its build or setup scripts", when: "when you run its scripts" },
  run: { action: "Run the app or its tests", when: "when you run the app" },
};

const RANK: Record<Severity, number> = { dangerous: 2, suspicious: 1, info: 0 };

/** Answer "what happens if I...?" for every action that would set something off. */
export function buildTimeline(findings: Finding[]): TimelineEntry[] {
  return (Object.keys(TRIGGERS) as Trigger[]).flatMap((trigger) => {
    const hits = findings.filter((f) => f.trigger === trigger && f.severity !== "info");
    if (!hits.length) return [];
    const severity = hits.reduce<Severity>((worst, f) => (RANK[f.severity] > RANK[worst] ? f.severity : worst), "info");
    return [{ trigger, action: TRIGGERS[trigger].action, severity, count: hits.length }];
  });
}

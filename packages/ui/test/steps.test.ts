import type { ScanReport } from "@repo-safety/core";
import { describe, expect, it } from "vitest";
import { shortPath, stepsOf } from "../src/steps.js";

const report = {
  timeline: [
    { trigger: "open", action: "", severity: "dangerous", count: 2 },
    { trigger: "git", action: "", severity: "info", count: 1 },
  ],
  findings: [
    { trigger: "open", severity: "suspicious", file: "a.json" },
    { trigger: "open", severity: "dangerous", file: ".vscode/tasks.json" },
  ],
} as unknown as ScanReport;

describe("stepsOf", () => {
  it("always gives the six steps, with the file and number of the worst findings", () => {
    const steps = stepsOf(report);
    expect(steps.map((s) => s.trigger)).toEqual(["open", "agent", "git", "install", "build", "run"]);
    expect(steps[0]).toEqual({ trigger: "open", severity: "dangerous", count: 1, file: ".vscode/tasks.json" });
  });
  it("shows notes that are only good to know as nothing found", () => expect(stepsOf(report)[2]).toEqual({ trigger: "git", count: 0 }));
});

it.each([
  ["package.json", "package.json"],
  [".vscode/tasks.json", ".vscode/tasks.json"],
  ["packages/server/src/setup.js", "…/setup.js"],
  ["a/very-long-file-name-that-hides.config.js", "…hat-hides.config.js"],
])("shortPath %s", (path, short) => expect(shortPath(path)).toBe(short));

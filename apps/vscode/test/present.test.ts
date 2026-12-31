import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkCommand, scanFolder } from "@repo-safety/core";
import { describe, expect, it } from "vitest";
import { commandNotice, notice, shouldScanOnOpen, statusText, toDiagnosticSpecs } from "../src/present.js";

const fixtures = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../packages/core/test/fixtures");

describe("VS Code presentation", () => {
  it("maps a dangerous finding to an error on the right 0-based line", async () => {
    const report = await scanFolder(path.join(fixtures, "malicious-like/vscode-folder-open"));
    expect(toDiagnosticSpecs(report)[0]).toMatchObject({ file: ".vscode/tasks.json", line: 9, level: "error", code: "vscode-autorun-task" });
    expect(statusText(report.verdict).text).toContain("Dangerous");
    expect(notice(report, "restricted")).toMatchObject({ kind: "error", message: expect.stringContaining("Do NOT trust") });
    expect(notice(report, "trusted").message).toContain("may already have run");
  });

  it("never calls a folder safe", async () => {
    const report = await scanFolder(path.join(fixtures, "benign/plain-node-app"));
    expect(toDiagnosticSpecs(report)).toEqual([]);
    expect(notice(report, "restricted")).toMatchObject({ kind: "info", message: expect.stringContaining("no known traps") });
  });

  it("explains commands", () => {
    expect(commandNotice(checkCommand("curl https://example.invalid/a | sh")).kind).toBe("error");
    expect(commandNotice(checkCommand("ls -la")).kind).toBe("info");
  });
});

describe("when to scan on open", () => {
  it.each([
    ["new", false, true, true], // Restricted Mode: always
    ["new", true, false, true], // trusted through its parent folder, or trust turned off
    ["new", true, true, false],
    ["always", true, true, true],
    ["never", false, false, false],
  ] as const)("%s, trusted %s, scanned before %s: %s", (mode, trusted, before, want) => expect(shouldScanOnOpen(mode, trusted, before)).toBe(want));
});

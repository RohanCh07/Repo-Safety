import { builtinRules } from "../rules/index.js";
import type { ScanReport, Severity } from "../types.js";
import { VERSION } from "../version.js";

const LEVEL: Record<Severity, "error" | "warning" | "note"> = { dangerous: "error", suspicious: "warning", info: "note" };

/** SARIF 2.1.0, the format GitHub code scanning and most CI tools read. */
export function toSarif(report: ScanReport): object {
  return {
    $schema: "https://json.schemastore.org/sarif-2.1.0.json",
    version: "2.1.0",
    runs: [
      {
        tool: {
          driver: {
            name: "Repo-Safety",
            version: VERSION,
            informationUri: "https://github.com/RohanCh07/Repo-Safety",
            rules: builtinRules.map((r) => ({ id: r.id, name: r.title, shortDescription: { text: r.title }, fullDescription: { text: r.description } })),
          },
        },
        results: report.findings.map((f) => ({
          ruleId: f.ruleId,
          level: LEVEL[f.severity],
          message: { text: `${f.title}. ${f.explanation}${f.recommendation ? ` What to do: ${f.recommendation}` : ""}` },
          locations: [
            {
              physicalLocation: {
                artifactLocation: { uri: f.file ? f.file.split("/").map(encodeURIComponent).join("/") : "." },
                region: { startLine: f.line ?? 1 },
              },
            },
          ],
        })),
      },
    ],
  };
}

// Everything here is offline and read-only. Code that talks to the network
// lives in @repo-safety/remote.
export * from "./types.js";
export * from "./ingest/index.js";
export { checkCommand, MAX_COMMAND_LENGTH, type CommandReport } from "./command.js";
export { builtinRules } from "./rules/index.js";
export { lookalikeOf, POPULAR_NPM, POPULAR_PYPI } from "./rules/install/dependencies.js";
export { buildReport, DISCLAIMER, VERDICT_LABEL } from "./report/index.js";
export { repoUrl, sourceUrl } from "./report/links.js";
export { formatMarkdown } from "./report/markdown.js";
export { safeOpenSteps, type SafeStep } from "./report/safe-open.js";
export { toSarif } from "./report/sarif.js";
export { formatCommandText, formatText } from "./report/text.js";
export { TRIGGERS } from "./report/timeline.js";
export { riskScore, verdictFor, sortFindings, countBySeverity } from "./scoring/index.js";
export { scanFiles, scanFolder, scanZip, scanZipBuffer, type ScanOptions } from "./scan.js";
export { VERSION } from "./version.js";

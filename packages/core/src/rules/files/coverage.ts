import { isAutorunFile, isHandWrittenSource, isInstalledDependency } from "../../ingest/classify.js";
import { isVendored } from "../../lib/paths.js";
import { findLine, quote } from "../../lib/text.js";
import type { Finding, Rule } from "../../types.js";

const RULE_ID = "scan-coverage";

/** Editor and hook files are a few KB. Anything bigger is padding. */
const SMALL_CONFIG = /(^|\/)(\.vscode\/(tasks|settings|launch|mcp)\.json|\.devcontainer\/devcontainer\.json|\.git\/(config|hooks\/[^/]+)|\.(claude|cursor|gemini)\/[^/]+\.json|\.mcp\.json)$/i;
const SMALL_CONFIG_MAX = 256 * 1024;

const SKIP_REASON: Partial<Record<string, string>> = {
  "too-large": "it is too large to read",
  unreadable: "it could not be opened",
  binary: "it is not readable as text",
};

/**
 * What the scan could NOT check, and tricks that exist only to make scanners
 * look away. An unread file is reported, never treated as harmless.
 */
export const coverageRule: Rule = {
  id: RULE_ID,
  title: "Files that could not be checked",
  description: "Finds important files that could not be read, and padding or hidden bytes meant to make scanners skip a file.",
  check(ctx) {
    const findings: Finding[] = [];
    let shippedDependencies = 0;
    let firstDependency = "";

    for (const file of ctx.files) {
      if (file.skipped === "dependency" || (ctx.source !== "folder" && isInstalledDependency(file.path))) {
        if (!ctx.isFixture(file.path)) {
          shippedDependencies++;
          firstDependency ||= file.path;
        }
        continue;
      }

      const why = file.skipped && SKIP_REASON[file.skipped];
      if (why && isAutorunFile(file.path) && !isVendored(file.path)) {
        findings.push({
          ruleId: RULE_ID,
          severity: "suspicious",
          title: "Important file could not be checked",
          explanation: `${file.path} can make tools run code by itself, but this scan couldn't read it because ${why}. Files like this are normally a few KB.`,
          recommendation: "Treat this project as unsafe until you know what is in this file.",
          file: file.path,
        });
      } else if (why && file.skipped !== "binary" && isHandWrittenSource(file.path) && !ctx.isFixture(file.path)) {
        findings.push({
          ruleId: RULE_ID,
          severity: "suspicious",
          title: "Source file could not be checked",
          explanation: `This scan couldn't read ${file.path} (${Math.round(file.size / 1048576)} MB) because ${why}. Hand-written code is almost never this big.`,
          recommendation: "Don't run this project until you know why this file is so large.",
          file: file.path,
        });
      }

      if (file.content !== undefined && file.size > SMALL_CONFIG_MAX && SMALL_CONFIG.test(file.path)) {
        findings.push({
          ruleId: RULE_ID,
          severity: "suspicious",
          title: "Config file is padded with junk",
          explanation: `${file.path} is ${Math.round(file.size / 1024)} KB. Files like this are normally a few KB, and extra junk is a trick to make scanners give up.`,
          recommendation: "Do not open this project outside a sandbox.",
          file: file.path,
        });
      }

      if (file.hasNulBytes && (isAutorunFile(file.path) || (isHandWrittenSource(file.path) && !ctx.isFixture(file.path)))) {
        findings.push({
          ruleId: RULE_ID,
          severity: "suspicious",
          title: "Hidden bytes make this file look like it isn't text",
          explanation: `${file.path} contains NUL bytes. Editors and tools still read it, but many scanners treat it as binary and skip it.`,
          recommendation: "Look at this file closely. Normal text files never contain these bytes.",
          file: file.path,
        });
      }
    }

    if (shippedDependencies > 0) {
      findings.push({
        ruleId: RULE_ID,
        severity: "suspicious",
        trigger: "run",
        title: "Installed packages are shipped inside the project",
        explanation: `The project includes node_modules (${shippedDependencies.toLocaleString("en-US")} files). Anyone could have changed those packages, and this scan does not check them.`,
        recommendation: "Delete the node_modules folder and install the packages again from the registry.",
        file: firstDependency.replace(/((?:^|\/)(?:node_modules|bower_components))\/.*$/i, "$1"),
      });
    }

    if (ctx.source === "repo") findings.push(...checkMissingFiles(ctx.missingFiles, ctx.files.find((f) => /^\.gitattributes$/i.test(f.path))?.content));
    return findings;
  },
};

/** `export-ignore` keeps a file out of the ZIP we scan, while `git clone` still delivers it. */
function checkMissingFiles(missing: string[], gitattributes: string | undefined): Finding[] {
  const risky = missing.filter((p) => isAutorunFile(p) || isHandWrittenSource(p));
  if (!risky.length) return [];
  const important = risky.filter(isAutorunFile);
  const shown = (important.length ? important : risky).slice(0, 4).map((p) => quote(p)).join(", ");
  return [
    {
      ruleId: RULE_ID,
      severity: important.length ? "suspicious" : "info",
      trigger: "open",
      title: "Some files are hidden from this scan",
      explanation:
        `The repo keeps ${risky.length} file${risky.length === 1 ? "" : "s"} out of its download, including ${shown}, but git clone still puts them on your computer. ` +
        "Libraries do this to keep downloads small, and it also hides files from scanners.",
      recommendation: "Clone the repo without opening it, then scan the folder with the VS Code extension or the command line tool.",
      file: ".gitattributes",
      ...(gitattributes ? findLine(gitattributes, /export-ignore/) : {}),
    },
  ];
}

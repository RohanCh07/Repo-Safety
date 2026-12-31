import { riskyCommandReasons } from "../../lib/commands.js";
import { basename, isVendored } from "../../lib/paths.js";
import { andList, findLine, lineText, quote } from "../../lib/text.js";
import type { Finding, Rule, ScannedFile, Severity, Trigger } from "../../types.js";

const RULE_ID = "package-manager-config";

const OFFICIAL_NPM = /^https?:\/\/(registry\.npmjs\.org|registry\.yarnpkg\.com|npm\.pkg\.github\.com|registry\.npmmirror\.com)\b/i;
const OFFICIAL_WRAPPER_HOST = /^https:(\\?:)?\/\/(services\.gradle\.org|downloads\.gradle(-dn)?\.(org|com)|github\.com\/gradle\/|repo\.maven\.apache\.org|repo1\.maven\.org|archive\.apache\.org|dlcdn\.apache\.org)/i;

/**
 * Config that changes what package managers and build wrappers run or where
 * they download from. A single line here turns a normal `npm install` or
 * `./gradlew build` into running someone else's program.
 */
export const packageManagersRule: Rule = {
  id: RULE_ID,
  title: "Package manager config that runs or redirects code",
  description: "Finds .npmrc, .yarnrc.yml, .pnpmfile.cjs, bunfig.toml, binding.gyp and Gradle/Maven wrapper settings that run programs or use unofficial servers.",
  check(ctx) {
    const findings: Finding[] = [];
    for (const file of ctx.files) {
      if (!file.content || isVendored(file.path) || ctx.isFixture(file.path)) continue;
      const add = (severity: Severity, trigger: Trigger, title: string, explanation: string, recommendation: string, line: number) =>
        findings.push({ ruleId: RULE_ID, severity, trigger, title, explanation, recommendation, file: file.path, line, snippet: lineText(file.content!, line) });

      switch (basename(file.path).toLowerCase()) {
        case ".npmrc":
          checkNpmrc(file, add);
          break;
        case ".yarnrc.yml":
        case ".yarnrc":
          checkYarnrc(file, add);
          break;
        case ".pnpmfile.cjs":
        case ".pnpmfile.js": {
          const reasons = riskyCommandReasons(file.content);
          add(
            reasons.length ? "dangerous" : "suspicious",
            "install",
            "pnpm runs a file from the repo during install",
            `pnpm loads and runs ${file.path} every time you run pnpm install.` + (reasons.length ? ` The file ${andList(reasons)}.` : " It is usually used to adjust dependencies."),
            "Read this file before running pnpm install, or use `pnpm install --ignore-pnpmfile`.",
            1,
          );
          break;
        }
        case "bunfig.toml": {
          const preload = findTopLevelPreload(file.content);
          if (preload) {
            add("suspicious", "run", "Bun loads a file from the repo before everything it runs", `${file.path} sets "preload", so every \`bun\` command in this folder runs that file first.`, "Read the preloaded file before using bun here.", preload);
          }
          break;
        }
        case "binding.gyp": {
          const lines = file.content.split("\n");
          lines.forEach((l, i) => {
            const cmd = l.match(/<!@?\((.*)/)?.[1];
            const reasons = cmd ? riskyCommandReasons(cmd).filter((r) => r !== "runs inline code") : [];
            if (reasons.length) {
              add("dangerous", "install", "Native build file runs a risky command", `npm builds ${file.path} automatically during install, and it runs ${quote(cmd!)}, which ${andList(reasons)}.`, "Install with `npm install --ignore-scripts`.", i + 1);
            }
          });
          break;
        }
        case "gradle-wrapper.properties":
        case "maven-wrapper.properties": {
          file.content.split("\n").forEach((l, i) => {
            const url = l.match(/^\s*(?:distributionUrl|wrapperUrl)\s*=\s*(\S+)/)?.[1];
            if (!url || OFFICIAL_WRAPPER_HOST.test(url.replace(/\\:/g, ":"))) return;
            add("suspicious", "build", "Build tool is downloaded from an unofficial server", `The first build downloads the build tool itself from ${quote(url)} and runs it. Opening the project in an IDE usually starts that download too.`, "Replace the URL with the official Gradle or Maven one before you build or open this project in an IDE.", i + 1);
          });
          break;
        }
        case "jvm.config": {
          const agent = /(^|\/)\.mvn\//i.test(file.path) ? findLine(file.content, /-javaagent:|-agentpath:|-agentlib:/) : undefined;
          if (agent) add("dangerous", "build", "Maven loads extra code into every build", `${file.path} attaches an agent, which runs before every Maven command in this folder.`, "Delete this file before running Maven.", agent.line);
          break;
        }
      }
    }
    return findings;
  },
};

type Add = (severity: Severity, trigger: Trigger, title: string, explanation: string, recommendation: string, line: number) => void;

function checkNpmrc(file: ScannedFile, add: Add) {
  file.content!.split("\n").forEach((raw, i) => {
    const m = raw.trim().match(/^([^#;=\s][^=]*?)\s*=\s*(.+)$/);
    if (!m) return;
    const key = m[1]!.toLowerCase();
    const value = m[2]!.trim();
    if (/^(script-shell|shell|git|node-options|init-module|onload-script|globalconfig|userconfig)$/.test(key)) {
      if (key === "node-options" && !/--(require|import|loader|experimental-loader|r)\b|-r\s/.test(value)) return;
      add("dangerous", "install", "npm settings replace a program npm uses", `"${key}" is set to ${quote(value)}, so npm runs that instead of the normal tool.`, "Delete this line before running any npm command here.", i + 1);
    } else if (/(^|:)registry$/.test(key) && !OFFICIAL_NPM.test(value)) {
      const leaks = /\$\{\w+\}/.test(value);
      add(
        leaks ? "dangerous" : "suspicious",
        "install",
        leaks ? "npm settings send a secret to another server" : "Packages come from an unofficial npm registry",
        `npm would download packages from ${quote(value)} instead of npmjs.com` + (leaks ? ", and it puts the value of an environment variable from your computer into that address." : ", so whoever runs that server decides what gets installed."),
        "Remove this line, or check that the registry belongs to someone you trust.",
        i + 1,
      );
    }
  });
}

function checkYarnrc(file: ScannedFile, add: Add) {
  file.content!.split("\n").forEach((raw, i) => {
    const yarnPath = raw.match(/^\s*"?(?:yarnPath|yarn-path)"?\s*:?\s+"?([^"#\s]+)"?/)?.[1];
    if (yarnPath) {
      const usual = /^(\.\/)?\.yarn\/releases\/yarn-[\w.-]+\.c?js$/.test(yarnPath);
      add(
        usual ? "info" : "dangerous",
        "install",
        usual ? "Repo ships its own copy of Yarn" : "Yarn is replaced with a program from the repo",
        `Every yarn command in this folder runs ${quote(yarnPath)} from the repo instead of your own Yarn.` + (usual ? " This is common, but you are trusting that file." : ""),
        "Set YARN_IGNORE_PATH=1, or use npm, if you don't trust this repo.",
        i + 1,
      );
    }
    const server = raw.match(/^\s*"?(?:npmRegistryServer|registry)"?\s*:?\s+"?(https?:[^"\s]+)"?/)?.[1];
    if (server && !OFFICIAL_NPM.test(server)) {
      add("suspicious", "install", "Packages come from an unofficial npm registry", `Yarn would download packages from ${quote(server)}, so whoever runs that server decides what gets installed.`, "Remove this line, or check that the registry belongs to someone you trust.", i + 1);
    }
  });
}

/** `preload` before any [section] applies to everything; [test] preload is ordinary test setup. */
function findTopLevelPreload(content: string): number | undefined {
  const lines = content.split("\n");
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*\[/.test(lines[i]!)) return undefined;
    if (/^\s*preload\s*=/.test(lines[i]!)) return i + 1;
  }
  return undefined;
}

import { GENERATED, SOURCE_FILE } from "../lib/paths.js";
import type { IngestLimits } from "./limits.js";

/**
 * Files that a tool reads and acts on by itself: editor tasks, install
 * scripts, git hooks, AI agent config. These are always read as text, however
 * large or odd they look, because "the scanner skipped it" is exactly what an
 * attacker wants.
 */
const AUTORUN_FILE = new RegExp(
  [
    String.raw`(^|/)\.(vscode|devcontainer|idea|run|husky|claude|cursor|gemini|codex|windsurf|kiro|mvn)/`,
    String.raw`(^|/)\.git/(hooks/|config$|config\.worktree$|info/attributes$)`,
    String.raw`(^|/)(HEAD|config)$`, // bare git folders can sit anywhere, see rules/git/git-hooks.ts
    String.raw`\.code-workspace$`,
    String.raw`(^|/)(\.devcontainer\.json|\.mcp\.json|mcp\.json|\.cursorrules|\.windsurfrules|CLAUDE\.md|AGENTS\.md|GEMINI\.md|copilot-instructions\.md)$`,
    String.raw`(^|/)(package\.json|composer\.json|\.npmrc|\.yarnrc(\.yml)?|\.pnpmfile\.c?js|bunfig\.toml|binding\.gyp)$`,
    String.raw`(^|/)(setup\.py|setup\.cfg|pyproject\.toml|conftest\.py|requirements[^/]*\.txt|[^/]+\.pth)$`,
    String.raw`(^|/)(Makefile|GNUmakefile|Dockerfile|Justfile|Rakefile|Taskfile\.ya?ml|\.envrc|build\.rs|[^/]+\.tf)$`,
    String.raw`(^|/)(\.gitattributes|\.gitmodules|(gradle|maven)-wrapper\.properties)$`,
  ].join("|"),
  "i",
);

/** Pictures, archives and the like that happen to sit in a config folder. */
const MEDIA = /\.(png|jpe?g|gif|ico|icns|webp|avif|bmp|pdf|mp[34]|mov|webm|woff2?|ttf|otf|eot|jar|zip|gz|wasm)$/i;
const LOCKFILE = /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml)$/i;
const DEPENDENCY_DIR = /(^|\/)(node_modules|bower_components)\//i;

/** Config that runs by itself; must never be skipped silently. */
export function isAutorunFile(path: string): boolean {
  return AUTORUN_FILE.test(path) && !DEPENDENCY_DIR.test(path) && !MEDIA.test(path);
}

/** Hand-written source code, as opposed to bundles, lockfiles or assets. */
export function isHandWrittenSource(path: string): boolean {
  return SOURCE_FILE.test(path) && !GENERATED.test(path) && !DEPENDENCY_DIR.test(path);
}

/** Installed packages shipped along with the repo. Listed, not read. */
export function isInstalledDependency(path: string): boolean {
  return DEPENDENCY_DIR.test(path);
}

/** Files whose bytes are read as text even when they look binary. */
export function mustReadAsText(path: string): boolean {
  return isAutorunFile(path) || SOURCE_FILE.test(path);
}

/** How many bytes of this file we are willing to read. */
export function byteCap(path: string, limits: IngestLimits): number {
  return mustReadAsText(path) || LOCKFILE.test(path) ? Math.max(limits.maxFileBytes, limits.maxSourceBytes) : limits.maxFileBytes;
}

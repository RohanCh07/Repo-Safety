import type { Rule } from "../types.js";
import { buildScriptsRule } from "./code/build-scripts.js";
import { dataTheftRule } from "./code/data-theft.js";
import { hiddenUnicodeRule } from "./code/hidden-unicode.js";
import { obfuscationRule } from "./code/obfuscation.js";
import { aiAgentsRule } from "./editor/ai-agents.js";
import { devcontainerRule } from "./editor/devcontainer.js";
import { jetbrainsRule } from "./editor/jetbrains.js";
import { vscodeSettingsRule } from "./editor/vscode-settings.js";
import { vscodeTasksRule } from "./editor/vscode-tasks.js";
import { coverageRule } from "./files/coverage.js";
import { symlinkRule } from "./files/symlinks.js";
import { gitHooksRule } from "./git/git-hooks.js";
import { dependenciesRule } from "./install/dependencies.js";
import { lockfilesRule } from "./install/lockfiles.js";
import { packageManagersRule } from "./install/package-managers.js";
import { packageScriptsRule } from "./install/package-scripts.js";
import { pythonInstallRule } from "./install/python-install.js";

/** Every built-in rule. Add new rules here. */
export const builtinRules: Rule[] = [
  // Opening the folder
  vscodeTasksRule,
  vscodeSettingsRule,
  devcontainerRule,
  jetbrainsRule,
  aiAgentsRule,
  // Using git
  gitHooksRule,
  // Installing
  packageScriptsRule,
  packageManagersRule,
  pythonInstallRule,
  dependenciesRule,
  lockfilesRule,
  // Building and running
  buildScriptsRule,
  obfuscationRule,
  hiddenUnicodeRule,
  dataTheftRule,
  // Everything else
  symlinkRule,
  coverageRule,
];

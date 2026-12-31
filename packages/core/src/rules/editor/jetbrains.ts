import { isVendored } from "../../lib/paths.js";
import { findLine } from "../../lib/text.js";
import type { Finding, Rule } from "../../types.js";

/**
 * JetBrains IDEs (IntelliJ, PyCharm, WebStorm) can run configured tasks when
 * a project opens ("Startup Tasks"), and run File Watchers whenever a file
 * changes. Both are stored in the project's .idea folder.
 */
export const jetbrainsRule: Rule = {
  id: "jetbrains-startup-task",
  title: "JetBrains startup tasks",
  description: "Finds .idea project files that run a configuration when the project opens or a file is saved.",
  check(ctx) {
    const findings: Finding[] = [];
    for (const file of ctx.files) {
      if (!/(^|\/)\.idea\/[^/]+\.xml$/i.test(file.path) || !file.content || isVendored(file.path) || ctx.isFixture(file.path)) continue;
      const startup = findLine(file.content, /ProjectStartup(Shared)?Configuration|ProjectStartupLocalConfiguration/);
      if (startup) {
        findings.push({
          ruleId: "jetbrains-startup-task",
          severity: "dangerous",
          trigger: "open",
          title: "JetBrains project runs a task when it opens",
          explanation: `${file.path} configures a "startup task", so IntelliJ / PyCharm / WebStorm runs a configuration as soon as you open the project.`,
          recommendation: "Delete the .idea folder before opening the project in a JetBrains IDE.",
          file: file.path,
          ...startup,
        });
      }
      const watcher = /watcherTasks\.xml$/i.test(file.path) ? findLine(file.content, /<option\s+name="program"\s+value="[^"]+"/) : undefined;
      if (watcher) {
        findings.push({
          ruleId: "jetbrains-startup-task",
          severity: "suspicious",
          trigger: "open",
          title: "JetBrains File Watcher runs a program when files change",
          explanation: `${file.path} makes the IDE start a program every time a matching file is saved.`,
          recommendation: "Check which program it starts, or delete the .idea folder before opening the project.",
          file: file.path,
          ...watcher,
        });
      }
    }
    return findings;
  },
};

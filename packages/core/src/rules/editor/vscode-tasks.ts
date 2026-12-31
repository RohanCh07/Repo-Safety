import { commandToString, isObject, locate, parseJsonc, walkObjects, type JsonDoc, type JsonPath } from "../../lib/json.js";
import { riskyCommandReasons, strongRiskReasons } from "../../lib/commands.js";
import { dirname, isVendored } from "../../lib/paths.js";
import { andList, quote } from "../../lib/text.js";
import type { Finding, Rule } from "../../types.js";

const OS_BLOCKS = ["windows", "linux", "osx"];

/**
 * VS Code tasks with `"runOptions": { "runOn": "folderOpen" }` start as soon
 * as the folder is opened and trusted. Some VS Code forks ship with that
 * trust check turned off. This is the trap used in the "Contagious
 * Interview" fake job campaigns.
 */
export const vscodeTasksRule: Rule = {
  id: "vscode-autorun-task",
  title: "VS Code task that runs when the folder opens",
  description: "Finds tasks in .vscode/tasks.json or .code-workspace files that run automatically or run risky commands.",
  check(ctx) {
    const findings: Finding[] = [];
    for (const file of ctx.files) {
      if (isVendored(file.path)) continue;
      const isTasks = /(^|\/)\.vscode\/tasks\.json$/i.test(file.path);
      const isWorkspace = /\.code-workspace$/i.test(file.path);
      if (!isTasks && !isWorkspace) continue;

      const doc = parseJsonc(file);
      if (!doc || !isObject(doc.value)) continue;
      const base: JsonPath = isWorkspace ? ["tasks"] : [];
      const container = isWorkspace ? doc.value["tasks"] : doc.value;
      const atRoot = isWorkspace || dirname(dirname(file.path)) === "";

      // Look at every object rather than only `tasks[]`: VS Code also accepts
      // task lists inside top-level "windows" / "linux" / "osx" blocks.
      walkObjects(container, (obj, path) => checkTask(doc, obj, [...base, ...path], atRoot, findings));
    }
    return findings;
  },
};

function commandOf(task: Record<string, unknown>): string {
  return [task, ...OS_BLOCKS.map((os) => task[os]).filter(isObject)]
    .flatMap((t) => [t["command"], t["args"], t["script"]])
    .map(commandToString)
    .filter(Boolean)
    .join(" ");
}

function checkTask(doc: JsonDoc, task: Record<string, unknown>, path: JsonPath, atRoot: boolean, out: Finding[]) {
  const last = path[path.length - 1];
  if (typeof last === "string" && OS_BLOCKS.includes(last) && !("tasks" in task) && typeof path[path.length - 2] === "number") return; // part of its parent task
  const command = commandOf(task);
  const label = typeof task["label"] === "string" ? task["label"] : typeof task["taskName"] === "string" ? task["taskName"] : "unnamed";
  const runOptions = task["runOptions"];
  const runsOnOpen = isObject(runOptions) && String(runOptions["runOn"]).toLowerCase() === "folderopen";

  if (runsOnOpen) {
    const reasons = riskyCommandReasons(command);
    const presentation = task["presentation"];
    const hidden = isObject(presentation) && (presentation["reveal"] === "never" || presentation["reveal"] === "silent" || presentation["close"] === true);
    out.push({
      ruleId: "vscode-autorun-task",
      severity: atRoot ? "dangerous" : "suspicious",
      trigger: "open",
      title: "Task runs automatically when the folder is opened in VS Code",
      explanation:
        `The task "${label}" is set to run on "folderOpen". As soon as you open this folder in VS Code and trust it, ` +
        `it runs ${command ? quote(command) : "a command"} on your computer without you clicking anything. ` +
        "Editors based on VS Code, such as Cursor, may not ask you first." +
        (reasons.length ? ` The command ${andList(reasons)}.` : "") +
        (hidden ? " It is also set up so you don't see it run." : "") +
        (atRoot ? "" : " It sits in a subfolder, so it only fires if that subfolder is opened directly."),
      recommendation: "Do not trust this folder in VS Code. Delete the task or the runOptions block, or open the project only in a disposable sandbox.",
      file: doc.file.path,
      ...locate(doc, [...path, "runOptions", "runOn"]),
    });
    return;
  }

  const reasons = strongRiskReasons(command);
  if (!reasons.length) return;
  const where = locate(doc, [...path, "command"]);
  out.push({
    ruleId: "vscode-autorun-task",
    severity: "suspicious",
    trigger: "build",
    title: "VS Code task runs a risky command",
    explanation:
      `The task "${label}" runs ${quote(command)}, which ${andList(reasons)}. ` +
      "It does not start by itself, but it would run if you or a README step tells you to run this task.",
    recommendation: "Read exactly what this command does before running the task.",
    file: doc.file.path,
    ...(where.line ? where : locate(doc, path)),
  });
}

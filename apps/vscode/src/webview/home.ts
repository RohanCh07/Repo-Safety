import { bag, belt, button, checkForm, commandAnswer, h, HEADLINE, tabs, verdictBlock } from "@repo-safety/ui";
import type { FolderState, ToHome } from "../protocol.js";
import { listen, send } from "./host.js";

const main = document.getElementById("main")!;
const folder = h("div", { class: "folder" });
const answer = h("div", { class: "answer", "aria-live": "polite" });
const run = (command: "scanWorkspace" | "scanFolder" | "scanZip" | "showReport") => () => send({ type: "run", command });
let last: FolderState["status"] | undefined;

function folderPart(s: FolderState): Node[] {
  const name = s.name ?? "This folder";
  switch (s.status) {
    case "none":
      return [];
    case "scanning":
      return [belt(name)];
    case "waiting":
      return [verdictBlock({ tone: "plain", target: name, headline: "Check this folder", text: "Reads the files without running any of them." }, button("Scan folder", run("scanWorkspace"), "primary"))];
    case "error":
      return [verdictBlock({ tone: "plain", target: name, headline: "The scan didn’t finish", text: s.summary ?? "" }, button("Scan again", run("scanWorkspace"), "button strong"))];
    default: {
      const text = {
        dangerous: s.restricted ? "Stay in Restricted Mode and don’t trust this folder." : "This folder is trusted, so something may already have run. Close it and read the report.",
        suspicious: s.summary ?? "",
        clear: "This lowers the risk. It can’t guarantee that the project is safe.",
      }[s.status];
      const headline = s.status === "dangerous" ? "This folder has traps" : HEADLINE[s.status];
      return [
        verdictBlock({ tone: s.status, target: name, headline, text, reveal: last === "scanning" }, button("Open full report", run("showReport"), "button strong"), button("Scan again", run("scanWorkspace"))),
        ...(s.steps ? [bag(s.steps, { maxPath: 14, onPick: run("showReport") })] : []),
      ];
    }
  }
}

const link = checkForm({
  label: "Link to the project",
  placeholder: "https://github.com/owner/repo",
  action: "Check repo",
  note: "Check it here before you clone it. GitHub, GitLab and Bitbucket.",
  submit(text) {
    if (!text) return "Paste the link to the project first.";
    send({ type: "link", text });
    return undefined;
  },
});
const command = checkForm({
  label: "Command someone asked you to run",
  placeholder: "curl -s https://… | sh",
  action: "Check command",
  note: "It is only read, never run.",
  multiline: true,
  submit(text) {
    answer.replaceChildren();
    if (!text) return "Paste the command here first.";
    send({ type: "command", text });
    return undefined;
  },
});
const files = h(
  "div",
  { class: "files" },
  h("p", {}, "Check a project you already have without opening it, so nothing in it can start."),
  button("Choose a folder", run("scanFolder"), "primary"),
  button("Choose a ZIP file", run("scanZip"), "primary"),
);

const title = h("h2", {}, "Check before you open");
main.replaceChildren(
  folder,
  title,
  tabs("What to check", [
    { id: "link", label: "Repo link", panel: h("div", {}, link) },
    { id: "command", label: "Command", panel: h("div", {}, command, answer) },
    { id: "files", label: "Files", panel: h("div", {}, files) },
  ]),
);

listen<ToHome>((m) => {
  if (m.type === "command") answer.replaceChildren(commandAnswer(m.report));
  else if (m.type === "message") (m.field === "link" ? link : command).querySelector(".message")!.textContent = m.text;
  else {
    folder.replaceChildren(...folderPart(m.state));
    title.textContent = m.state.status === "none" ? "Check before you open" : "Check something else";
    last = m.state.status;
  }
});

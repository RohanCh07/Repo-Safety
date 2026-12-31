import { checkCommand, MAX_COMMAND_LENGTH } from "@repo-safety/core/command";
import { button, checkForm, commandAnswer, h, mark, tabs, verdictBlock } from "@repo-safety/ui";
import { renderResult } from "./result.js";
import { repoFromLink, type BadgeState, type Message, type PageStatus, type RepoPage, type TabMessage } from "./shared.js";

// The toolbar popup: the answer for the repo in this tab, or a place to check something else.

if (matchMedia("(prefers-color-scheme: dark)").matches) document.body.classList.add("dark");
const main = document.getElementById("main")!;
document.getElementById("brand")!.prepend(mark());
const options = () => void chrome.runtime.openOptionsPage();
document.getElementById("options")!.addEventListener("click", options);

const noAnswer = (): BadgeState => ({ verdict: "error" });

function start() {
  const answer = h("div", { class: "answer", "aria-live": "polite" });
  const link = checkForm({
    label: "Link to the project",
    placeholder: "https://github.com/owner/repo",
    action: "Check repo",
    note: "GitHub, GitLab and Bitbucket. Nothing in the project is run.",
    submit(text) {
      const page = repoFromLink(text);
      if (!page) return "Paste a link to a repo on GitHub, GitLab or Bitbucket.";
      void checkPage(page);
      return undefined;
    },
  });
  const command = checkForm({
    label: "Command someone asked you to run",
    placeholder: "curl -s https://… | sh",
    action: "Check",
    note: "It is only read, and it stays on your computer.",
    multiline: true,
    submit(text) {
      answer.replaceChildren();
      if (!text) return "Paste the command here first.";
      if (text.length > MAX_COMMAND_LENGTH) return "That is too long to check. Treat it as unsafe.";
      answer.replaceChildren(commandAnswer(checkCommand(text)));
      return undefined;
    },
  });
  main.replaceChildren(
    h("div", { class: "start" }, h("h1", {}, "Check it before you open it"), h("p", {}, "Open a repo to see its answer here, or paste what you were sent.")),
    tabs("What to check", [
      { id: "link", label: "Repo link", panel: h("div", {}, link) },
      { id: "command", label: "Command", panel: h("div", {}, command, answer) },
    ]),
  );
}

function show(page: RepoPage, state: BadgeState, check: () => void, reveal = false) {
  main.replaceChildren(...renderResult(page.path, state, { check, options, reveal }), h("div", { class: "another" }, button("Check something else", start, "link")));
}

/** A repo from a pasted link. */
async function checkPage(page: RepoPage) {
  const again = () => void checkPage(page);
  show(page, { verdict: "scanning" }, again);
  show(page, await chrome.runtime.sendMessage<Message, BadgeState>({ type: "check", page }).catch(noAnswer), again, true);
}

/** The repo in this tab. The page does the check, so its badge and this popup always agree. */
async function checkTab(tabId: number, page: RepoPage) {
  const again = () => void checkTab(tabId, page);
  show(page, { verdict: "scanning" }, again);
  show(page, await chrome.tabs.sendMessage<TabMessage, BadgeState>(tabId, { type: "check" }).catch(noAnswer), again, true);
}

async function open() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const tabId = tab?.id;
  // Only pages with our content script answer.
  const status = tabId === undefined ? undefined : await chrome.tabs.sendMessage<TabMessage, PageStatus>(tabId, { type: "status" }).catch(() => undefined);
  if (tabId === undefined || !status?.page) return start();
  const { page, state } = status;
  if (status.private) {
    main.replaceChildren(
      verdictBlock({ tone: "plain", target: page.path, headline: "This repo is private", text: "Its address is never sent. To check it, scan the folder with the VS Code extension or the command line tool." }),
      h("div", { class: "another" }, button("Check something else", start, "link")),
    );
  } else if (state?.verdict === "scanning") void checkTab(tabId, page);
  else show(page, state ?? { verdict: "ask" }, () => void checkTab(tabId, page));
}

void open();

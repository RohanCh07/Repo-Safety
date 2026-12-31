import { FOLDER, icon, ITEM } from "@repo-safety/ui";
import { Panel } from "./panel.js";
import { badgeLabel, commitFromGitHubData, loadSettings, repoFromPage, type BadgeState, type Message, type PageStatus, type RepoPage, type TabMessage } from "./shared.js";

const BADGE_ID = "repo-safety-badge";
let current = "";
let status: PageStatus = {};
let panel: Panel | undefined;
/** Checks the current repo. A check that is already running is shared. */
let check: () => Promise<BadgeState> = async () => ({ verdict: "error" });

function currentPage(): RepoPage | undefined {
  const page = repoFromPage(location.hostname, location.pathname, document.body.dataset["projectFullPath"]);
  if (page?.host !== "github") return page;
  for (const el of document.querySelectorAll('script[data-target="react-app.embeddedData"], script[data-target="react-partial.embeddedData"]')) {
    const commit = commitFromGitHubData(el.textContent ?? "", page.path);
    if (commit) return { ...page, ref: commit };
  }
  return page;
}

/** Private repos stay private: their names are never sent anywhere on their own. */
function visibility(host: RepoPage["host"]): "public" | "private" | "unknown" {
  if (host === "github") {
    const flag = document.querySelector<HTMLMetaElement>('meta[name="octolytics-dimension-repository_public"]')?.content;
    return flag === "true" ? "public" : flag === "false" ? "private" : "unknown";
  }
  if (host === "gitlab" && document.querySelector('.visibility-icon [data-testid="earth-icon"]')) return "public";
  return "unknown";
}

function addBadge(name: string): HTMLButtonElement {
  const badge = document.createElement("button");
  badge.id = BADGE_ID;
  badge.className = "repo-safety-badge";
  badge.type = "button";
  badge.setAttribute("aria-haspopup", "dialog");
  badge.setAttribute("aria-expanded", "false");
  // Next to the repo name when the page has a known header; otherwise in the corner.
  const title = document.querySelector('[data-testid="repo-name-link"], #repository-container-header strong[itemprop="name"], [data-testid="project-name-content"]');
  if (title?.parentElement) title.parentElement.append(badge);
  else {
    badge.classList.add("floating");
    document.body.append(badge);
  }
  panel = new Panel(name, badge, () => void check());
  badge.addEventListener("click", () => {
    const state = status.state;
    if (!state) return;
    panel?.toggle(state);
    if (state.verdict === "ask" && panel?.open) void check(); // the badge already says "Check this repo"
  });
  return badge;
}

function render(state: BadgeState) {
  status.state = state;
  const badge = document.getElementById(BADGE_ID) ?? addBadge(status.page!.path);
  const { text, title } = badgeLabel(state);
  badge.replaceChildren(icon("repo-safety-mark", [["repo-safety-folder", FOLDER], ["repo-safety-item", ITEM]]), text);
  badge.title = title;
  badge.setAttribute("aria-label", `Repo-Safety: ${text}`);
  badge.dataset["verdict"] = state.verdict;
  panel?.update(state);
}

async function update() {
  const page = currentPage();
  const key = page ? `${page.host}/${page.path}` : "";
  if (key === current && (!page || status.private || document.getElementById(BADGE_ID))) return;
  current = key;
  panel?.close();
  document.getElementById(BADGE_ID)?.remove();
  status = page ? { page, private: visibility(page.host) === "private" } : {};
  if (!page || status.private) return;

  let running: Promise<BadgeState> | undefined;
  check = () =>
    (running ??= (async () => {
      render({ verdict: "scanning" });
      const state = await chrome.runtime.sendMessage<Message, BadgeState>({ type: "check", page }).catch((): BadgeState => ({ verdict: "error" }));
      if (current === key) render(state); // otherwise the person moved on
      return state;
    })().finally(() => (running = undefined)));
  const { auto } = await loadSettings();
  if (current !== key) return;
  if (auto && visibility(page.host) === "public") await check();
  else render({ verdict: "ask" });
}

chrome.runtime.onMessage.addListener((msg: TabMessage, _sender, sendResponse) => {
  if (msg?.type === "status") sendResponse(status);
  if (msg?.type !== "check") return false;
  void check().then(sendResponse);
  return true; // the answer comes later
});

// These sites change pages without reloading, so look again when the address changes.
void update();
let lastPath = location.pathname;
new MutationObserver(() => {
  if (location.pathname === lastPath) return;
  lastPath = location.pathname;
  void update();
}).observe(document.documentElement, { childList: true, subtree: true });
document.addEventListener("turbo:load", () => void update());

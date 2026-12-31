import { badgeLabel, commitFromGitHubData, loadSettings, repoFromPage, type BadgeState, type Message, type RepoPage } from "./shared.js";

const BADGE_ID = "repo-safety-badge";
let current = "";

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

function render(state: BadgeState, onClick: () => void) {
  let badge = document.getElementById(BADGE_ID) as HTMLButtonElement | null;
  if (!badge) {
    badge = document.createElement("button");
    badge.id = BADGE_ID;
    badge.className = "repo-safety-badge";
    badge.type = "button";
    // Next to the repo name when the page has a known header; otherwise in the corner.
    const name = document.querySelector('[data-testid="repo-name-link"], #repository-container-header strong[itemprop="name"], [data-testid="project-name-content"]');
    if (name?.parentElement) name.parentElement.append(badge);
    else {
      badge.classList.add("floating");
      document.body.append(badge);
    }
  }
  const { text, title } = badgeLabel(state);
  const mark = document.createElement("span");
  mark.className = "repo-safety-mark";
  badge.replaceChildren(mark, document.createTextNode(text));
  badge.title = title;
  badge.dataset["verdict"] = state.verdict;
  badge.onclick = onClick;
}

async function update() {
  const page = currentPage();
  const key = page ? `${page.host}/${page.path}` : "";
  if (key === current && (!page || document.getElementById(BADGE_ID))) return;
  current = key;
  document.getElementById(BADGE_ID)?.remove();
  if (!page || visibility(page.host) === "private") return;

  const check = async () => {
    render({ verdict: "scanning" }, () => undefined);
    const state = await chrome.runtime.sendMessage<Message, BadgeState>({ type: "check", page }).catch(() => ({ verdict: "error" }) as BadgeState);
    if (current !== key) return; // the person moved on
    render(state, state.reportUrl ? () => window.open(state.reportUrl, "_blank", "noopener") : () => void check());
  };
  const { auto } = await loadSettings();
  if (current !== key) return;
  if (auto && visibility(page.host) === "public") await check();
  else render({ verdict: "ask" }, () => void check());
}

// These sites change pages without reloading, so look again when the address changes.
void update();
let lastPath = location.pathname;
new MutationObserver(() => {
  if (location.pathname === lastPath) return;
  lastPath = location.pathname;
  void update();
}).observe(document.documentElement, { childList: true, subtree: true });
document.addEventListener("turbo:load", () => void update());

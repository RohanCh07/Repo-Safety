import { actionBadge, loadSettings, type BadgeState, type Message, type RepoPage } from "./shared.js";

const REPO_LINKS = ["https://github.com/*/*", "https://gitlab.com/*/*", "https://bitbucket.org/*/*"];
const COMMIT = /^[0-9a-f]{40}$/;
/** A branch can move at any time; a commit can't. */
const BRANCH_CACHE_MS = 2 * 60_000;
const COMMIT_CACHE_MS = 60 * 60_000;

interface Scan {
  id: string;
  status: "queued" | "running" | "done" | "failed";
  error?: string;
}
interface Badge extends Scan {
  reportPath: string;
  verdict?: "clear" | "suspicious" | "dangerous";
  score?: number;
  summary?: string;
  commit?: string;
}

async function getJson<T extends object>(url: string): Promise<T> {
  const res = await fetch(url).catch(() => {
    throw new Error("Couldn't reach the Repo-Safety server. Check the extension's options.");
  });
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(body.error ?? `The server answered with an error (${res.status}).`);
  return body;
}

/** Ask the server about a repo and wait for the scan to finish (up to about 90 s). */
async function check(page: RepoPage): Promise<BadgeState> {
  const { api } = await loadSettings();
  const key = `badge:${api}:${page.host}:${page.path}@${page.ref ?? ""}`.toLowerCase();
  const cached = (await chrome.storage.session.get(key))[key] as { until: number; state: BadgeState } | undefined;
  if (cached && Date.now() < cached.until) return cached.state;

  const url = `${api}/api/repos/${page.host}/${page.path.split("/").map(encodeURIComponent).join("/")}${page.ref ? `?ref=${encodeURIComponent(page.ref)}` : ""}`;
  try {
    let badge = await getJson<Badge>(url);
    if (badge.status === "queued" || badge.status === "running") {
      await finished(`${api}/api/scans/${badge.id}`);
      badge = await getJson<Badge>(url);
    }
    const reportUrl = `${api}${badge.reportPath}`;
    if (badge.status !== "done" || !badge.verdict) return { verdict: "error", error: badge.error ?? "The scan didn't finish.", reportUrl };
    const { verdict, score, summary, commit } = badge;
    const state: BadgeState = { verdict, reportUrl, ...(score === undefined ? {} : { score }), ...(summary ? { summary } : {}), ...(commit ? { commit } : {}) };
    const ttl = page.ref && COMMIT.test(page.ref) ? COMMIT_CACHE_MS : BRANCH_CACHE_MS;
    await chrome.storage.session.set({ [key]: { until: Date.now() + ttl, state } });
    return state;
  } catch (err) {
    return { verdict: "error", error: (err as Error).message };
  }
}

async function finished(url: string): Promise<void> {
  let delay = 700;
  for (let waited = 0; waited < 90_000; waited += delay) {
    await new Promise((resolve) => setTimeout(resolve, delay));
    const { status } = await getJson<Scan>(url);
    if (status === "done" || status === "failed") return;
    delay = Math.min(delay * 1.5, 5000);
  }
  throw new Error("The scan is taking too long. Try again in a minute.");
}

chrome.runtime.onMessage.addListener((msg: Message, sender, sendResponse) => {
  if (msg?.type !== "check") return false;
  const tabId = sender.tab?.id;
  const show = (s: BadgeState) => {
    if (tabId === undefined) return;
    const { text, color } = actionBadge(s.verdict);
    void chrome.action.setBadgeText({ tabId, text }).catch(() => undefined); // the tab may be gone
    void chrome.action.setBadgeBackgroundColor({ tabId, color }).catch(() => undefined);
  };
  show({ verdict: "scanning" });
  void check(msg.page).then((state) => {
    show(state);
    sendResponse(state);
  });
  return true; // the answer comes later
});

/** Open the website with something to check. Commands go after "#", which browsers never send to a server. */
async function openSite(what: { url?: string; command?: string } = {}) {
  const { api } = await loadSettings();
  const target = what.url ? `/?url=${encodeURIComponent(what.url)}` : what.command ? `/#command=${encodeURIComponent(what.command)}` : "/";
  await chrome.tabs.create({ url: api + target });
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus?.create({ id: "link", title: "Check this repo with Repo-Safety", contexts: ["link"], targetUrlPatterns: REPO_LINKS });
  chrome.contextMenus?.create({ id: "command", title: "Check this command with Repo-Safety", contexts: ["selection"] });
});
chrome.contextMenus?.onClicked.addListener((info) => {
  void openSite(info.menuItemId === "link" ? { url: info.linkUrl } : { command: info.selectionText });
});
chrome.action.onClicked.addListener(() => void openSite());

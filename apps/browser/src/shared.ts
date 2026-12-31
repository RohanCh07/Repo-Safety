declare const REPO_SAFETY_API: string | undefined;

/** Set at build time (see build.mjs). People can point the extension elsewhere in its options. */
export const DEFAULT_API = typeof REPO_SAFETY_API === "string" ? REPO_SAFETY_API : "http://localhost:8080";

export type Host = "github" | "gitlab" | "bitbucket";

const HOSTS: Record<string, Host> = { "github.com": "github", "gitlab.com": "gitlab", "bitbucket.org": "bitbucket" };

/** Top-level paths that are pages of the site, not accounts. */
const RESERVED: Record<Host, Set<string>> = {
  github: new Set(
    ("about account apps codespaces collections contact copilot customer-stories dashboard enterprise events explore features issues login logout marketplace new " +
      "notifications orgs organizations pricing pulls search security settings signup site sponsors stars team topics trending users").split(" "),
  ),
  gitlab: new Set("admin dashboard explore groups help search users -".split(" ")),
  bitbucket: new Set("account blog dashboard product repo search support".split(" ")),
};

export interface RepoPage {
  host: Host;
  /** "owner/repo", or "group/subgroup/project" on GitLab. */
  path: string;
  /** Commit or branch shown on the page, when known. */
  ref?: string;
}

const NAME = /^[A-Za-z0-9_.-]{1,100}$/;

/**
 * Work out which repo a page belongs to, if any. A GitLab address alone can't
 * tell a project from a subgroup, so the page has to say (`gitlabProject`).
 */
export function repoFromPage(hostname: string, pathname: string, gitlabProject?: string): RepoPage | undefined {
  const host = HOSTS[hostname];
  if (!host) return undefined;
  const parts = pathname.split("/").filter(Boolean).map(safeDecode);
  if (host === "gitlab") {
    const project = gitlabProject?.split("/") ?? [];
    if (project.length < 2 || !project.every((p) => NAME.test(p))) return undefined;
    const rest = parts.slice(project.length);
    return withRef({ host, path: project.join("/") }, rest[0] === "-" && rest[1] === "tree" ? rest.slice(2) : []);
  }
  const [owner, repo] = parts;
  if (!owner || !repo || RESERVED[host].has(owner.toLowerCase()) || !NAME.test(owner) || !NAME.test(repo)) return undefined;
  if (host === "bitbucket" && repo === "workspace") return undefined;
  const marker = host === "github" ? "tree" : "src";
  return withRef({ host, path: `${owner}/${repo.replace(/\.git$/, "")}` }, parts[2] === marker ? parts.slice(3, host === "bitbucket" ? 4 : undefined) : []);
}

function withRef(page: RepoPage, ref: string[]): RepoPage {
  const joined = ref.join("/");
  return joined && /^[\w./@+-]{1,200}$/.test(joined) ? { ...page, ref: joined } : page;
}

function safeDecode(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

/** The exact commit GitHub is showing, from the data embedded in the page. */
export function commitFromGitHubData(json: string, repoPath: string): string | undefined {
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  const [owner = "", name = ""] = repoPath.split("/");
  // The data of the previous page can linger after in-page navigation, so check that it is about this repo.
  const about = /"ownerLogin":"([^"]+)"/.exec(json)?.[1];
  if (!about || !same(about, owner) || !json.toLowerCase().includes(`"name":"${name.toLowerCase()}"`)) return undefined;
  return /"refInfo":\{[^}]*"currentOid":"([0-9a-f]{40})"/.exec(json)?.[1];
}

export type BadgeVerdict = "clear" | "suspicious" | "dangerous" | "scanning" | "ask" | "error";

export interface BadgeState {
  verdict: BadgeVerdict;
  score?: number;
  summary?: string;
  commit?: string;
  reportUrl?: string;
  error?: string;
}

/** Text and tooltip for the badge shown on the page. */
export function badgeLabel(s: BadgeState): { text: string; title: string } {
  const at = s.commit ? ` Checked at commit ${s.commit.slice(0, 7)}.` : "";
  switch (s.verdict) {
    case "dangerous":
      return { text: "Repo-Safety: dangerous", title: `${s.summary ?? "Traps found."}${at} Click for the report.` };
    case "suspicious":
      return { text: "Repo-Safety: look closer", title: `${s.summary ?? "Items worth checking."}${at} Click for the report.` };
    case "clear":
      return { text: "Repo-Safety: no known traps", title: `No known traps found. This lowers risk but can't guarantee safety.${at} Click for the report.` };
    case "scanning":
      return { text: "Repo-Safety: checking…", title: "Checking this repo without running any of its code." };
    case "ask":
      return { text: "Check with Repo-Safety", title: "Sends the address of this repo to the Repo-Safety server. Only public repos can be checked." };
    case "error":
      return { text: "Repo-Safety: couldn't check", title: `${s.error ?? "The Repo-Safety server didn't answer."} Click to try again.` };
  }
}

/** Toolbar icon badge: short text and colour per verdict. */
export function actionBadge(v: BadgeVerdict): { text: string; color: string } {
  return {
    dangerous: { text: "!", color: "#c81e34" },
    suspicious: { text: "?", color: "#b35a00" },
    clear: { text: "✓", color: "#1f7a4d" },
    scanning: { text: "…", color: "#51657a" },
    ask: { text: "", color: "#51657a" },
    error: { text: "", color: "#51657a" },
  }[v];
}

export interface Settings {
  api: string;
  /** Check public repos as soon as their page opens. */
  auto: boolean;
}

export async function loadSettings(): Promise<Settings> {
  const { api, auto } = await chrome.storage.sync.get(["api", "auto"]);
  return { api: (typeof api === "string" && api ? api : DEFAULT_API).replace(/\/+$/, ""), auto: auto !== false };
}

export type Message = { type: "check"; page: RepoPage };

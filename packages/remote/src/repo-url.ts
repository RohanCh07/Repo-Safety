import type { RepoOrigin } from "@repo-safety/core";
import { SourceError } from "./errors.js";

export type Host = RepoOrigin["host"];

export interface RepoRef {
  host: Host;
  /** On GitLab this can be a path of groups, such as "group/subgroup". */
  owner: string;
  repo: string;
  /** Branch, tag or commit. Undefined means the default branch. */
  ref?: string;
}

export const DOMAINS: Record<Host, string> = { github: "github.com", gitlab: "gitlab.com", bitbucket: "bitbucket.org" };
const HOSTS = new Map(Object.entries(DOMAINS).map(([host, domain]) => [domain, host as Host]));

const NAME = /^(?!\.{1,2}$)[A-Za-z0-9_.-]{1,100}$/;
const REF = /^(?!.*\.\.)[A-Za-z0-9_][A-Za-z0-9_./@+-]{0,199}$/;

/**
 * Parse a repo link like https://github.com/owner/repo/tree/main. Only the
 * three supported hosts are accepted, which also prevents the server from
 * being used to fetch arbitrary URLs (SSRF).
 */
export function parseRepoUrl(input: string): RepoRef {
  let raw = input.trim().slice(0, 2000);
  // Links get copied out of `git clone ...` and chat messages.
  raw = raw.replace(/^git\s+clone\s+/i, "").replace(/^<|>$/g, "").split(/\s/)[0] ?? "";
  const ssh = raw.match(/^(?:ssh:\/\/)?git@([\w.-]+)[:/](.+)$/);
  if (ssh) raw = `https://${ssh[1]}/${ssh[2]}`;
  if (/^[\w.-]+\/[\w.-]+$/.test(raw) && !HOSTS.has(raw.split("/")[0]!.toLowerCase())) raw = `https://github.com/${raw}`; // "owner/repo" shorthand
  if (/^(www\.)?(github\.com|gitlab\.com|bitbucket\.org)\//i.test(raw)) raw = `https://${raw}`;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new SourceError("That doesn't look like a link. Paste something like https://github.com/owner/repo.");
  }
  const host = HOSTS.get(url.hostname.toLowerCase().replace(/^www\./, ""));
  if (url.protocol !== "https:" || !host || url.username || url.password || url.port) {
    throw new SourceError("Only https links to github.com, gitlab.com or bitbucket.org are supported.");
  }

  let parts: string[];
  try {
    parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  } catch {
    throw new SourceError("That link has characters we can't read.");
  }

  // GitLab puts "/-/" between the project path (any depth) and everything else.
  let project = parts.slice(0, 2);
  let rest = parts.slice(2);
  if (host === "gitlab") {
    const dash = parts.indexOf("-");
    project = dash === -1 ? parts : parts.slice(0, dash);
    rest = dash === -1 ? [] : parts.slice(dash + 1);
  }
  const repo = project.at(-1)?.replace(/\.git$/, "");
  const owners = project.slice(0, -1);
  if (!repo || owners.length === 0 || owners.length > 10 || !NAME.test(repo) || !owners.every((o) => NAME.test(o))) {
    throw new SourceError("Couldn't find an owner and repository name in that link.");
  }

  let ref: string | undefined;
  if (rest.length > 1 && ["tree", "commit", "commits", "src"].includes(rest[0]!)) ref = rest.slice(1).join("/");
  else if (rest.length > 1 && rest[0] === "blob") ref = rest[1];
  if (ref && !REF.test(ref)) throw new SourceError("That branch or commit name has unsupported characters.");
  return { host, owner: owners.join("/"), repo, ...(ref ? { ref } : {}) };
}

/** True when the text looks like a repo link rather than a path on disk. */
export function looksLikeRepoUrl(input: string): boolean {
  return /^(https?:\/\/|git@|ssh:\/\/|(www\.)?(github\.com|gitlab\.com|bitbucket\.org)\/)/i.test(input.trim());
}

export function repoLabel(r: RepoRef): string {
  return `${DOMAINS[r.host]}/${r.owner}/${r.repo}${r.ref ? `@${r.ref}` : ""}`;
}

/** Host, owner and name in one lowercase string, for cache keys. */
export function repoKey(r: RepoRef): string {
  return `${r.host}:${r.owner}/${r.repo}`.toLowerCase();
}

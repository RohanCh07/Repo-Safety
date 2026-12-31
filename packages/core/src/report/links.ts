import type { RepoOrigin } from "../types.js";

const encodePath = (p: string) => p.split("/").map(encodeURIComponent).join("/");

export function repoUrl(o: RepoOrigin): string {
  const domain = o.host === "bitbucket" ? "bitbucket.org" : `${o.host}.com`;
  return `https://${domain}/${encodePath(o.owner)}/${encodeURIComponent(o.repo)}`;
}

/** Link to a file and line at the exact commit that was scanned. */
export function sourceUrl(o: RepoOrigin, file: string, line?: number): string {
  const ref = o.commit ?? "HEAD";
  const path = encodePath(file);
  switch (o.host) {
    case "github":
      return `${repoUrl(o)}/blob/${ref}/${path}?plain=1${line ? `#L${line}` : ""}`;
    case "gitlab":
      return `${repoUrl(o)}/-/blob/${ref}/${path}?plain=1${line ? `#L${line}` : ""}`;
    case "bitbucket":
      return `${repoUrl(o)}/src/${ref}/${path}${line ? `#lines-${line}` : ""}`;
  }
}

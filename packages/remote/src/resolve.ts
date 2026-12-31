import { SourceError } from "./errors.js";
import { hosts, type HostRequest } from "./hosts/index.js";
import { getCapped } from "./http.js";
import { DOMAINS, type RepoRef } from "./repo-url.js";

const NOT_FOUND = "Repository or branch not found (private repos aren't supported yet).";

/**
 * Resolve a branch, tag or HEAD to a commit, so reports are cached per commit
 * and never go stale. Returns undefined when the host can't be reached; the
 * scan still runs then, it just isn't cached.
 */
export async function resolveCommit(repo: RepoRef, req: HostRequest = {}): Promise<string | undefined> {
  if (repo.ref && /^[0-9a-f]{40}$/.test(repo.ref)) return repo.ref;
  try {
    let missing = 0;
    const candidates = refCandidates(repo.ref);
    for (const ref of candidates) {
      const answer = await hosts[repo.host].commitFromApi({ ...repo, ref }, req);
      if (answer.kind === "found") return answer.commit;
      if (answer.kind === "unknown") break;
      missing++;
    }
    if (missing === candidates.length) throw new SourceError(NOT_FOUND, 404);
  } catch (err) {
    if (err instanceof SourceError && err.status < 500) throw err;
  }
  // The API has a low hourly limit without a token. Git's own protocol doesn't.
  return commitFromGit(repo, req).catch(() => undefined);
}

/**
 * In ".../tree/main/src" the branch is "main", in ".../tree/feature/login" it
 * is "feature/login", and the link alone doesn't say which. Git never allows
 * both "a" and "a/b" as branches, so trying each length can't pick a wrong one.
 */
function refCandidates(ref: string | undefined): (string | undefined)[] {
  const parts = ref?.split("/") ?? [];
  if (parts.length < 2) return [ref];
  return parts.slice(0, 5).map((_, i) => parts.slice(0, i + 1).join("/"));
}

/** The same request `git ls-remote` makes. The default branch comes first. */
export async function commitFromGit(repo: RepoRef, req: HostRequest = {}): Promise<string | undefined> {
  const suffix = repo.host === "github" ? "" : ".git";
  const res = await getCapped(`https://${DOMAINS[repo.host]}/${repo.owner}/${repo.repo}${suffix}/info/refs?service=git-upload-pack`, {
    ...req,
    githubToken: undefined, // this endpoint takes Basic auth, not a bearer token
    maxBytes: repo.ref ? 8 * 1024 * 1024 : 4096,
    truncate: true,
  });
  if (res.status !== 200) return undefined;
  const wanted = refCandidates(repo.ref).flatMap((ref) => (ref ? [`refs/heads/${ref}`, `refs/tags/${ref}^{}`, `refs/tags/${ref}`] : ["HEAD"]));
  const refs = new Map<string, string>();
  for (const m of res.body.toString("latin1").matchAll(/([0-9a-f]{40}) ([^\0\n]+)/g)) refs.set(m[2]!, m[1]!);
  for (const name of wanted) if (refs.has(name)) return refs.get(name);
  return undefined;
}

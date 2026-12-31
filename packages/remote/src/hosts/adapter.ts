import type { RepoRef } from "../repo-url.js";
import type { RequestOptions } from "../http.js";

export type HostRequest = Pick<RequestOptions, "fetch" | "githubToken">;

/** What differs between Git hosts. Add a new host by adding one of these. */
export interface HostAdapter {
  archiveUrl(repo: RepoRef, commit?: string): string;
  /** Ask the host's API for the commit behind a branch, tag or HEAD. */
  commitFromApi(repo: RepoRef, req: HostRequest): Promise<ApiCommit>;
  /** Every file path in a commit, or undefined when the host can't say. */
  listFiles?(repo: RepoRef, commit: string, req: HostRequest): Promise<string[] | undefined>;
  /** Address of a single file at a commit. */
  rawFileUrl?(repo: RepoRef, commit: string, path: string): string;
}

/** `unknown` means the API didn't answer (rate limit, outage), not that the repo is missing. */
export type ApiCommit = { kind: "found"; commit: string } | { kind: "missing" } | { kind: "unknown" };

const SHA = /^[0-9a-f]{40}$/;

export function apiCommit(status: number, sha: string | undefined, missing: number[] = [404]): ApiCommit {
  if (missing.includes(status)) return { kind: "missing" };
  return status === 200 && sha && SHA.test(sha) ? { kind: "found", commit: sha } : { kind: "unknown" };
}

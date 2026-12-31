import { readZipBuffer, resolveLimits, scanFiles, type Finding, type RepoOrigin, type ScanReport, type ScannedFile } from "@repo-safety/core";
import { fetchRepo } from "./fetch-repo.js";
import type { FetchLike } from "./http.js";
import { checkReputation } from "./registry/reputation.js";
import { resolveCommit } from "./resolve.js";
import { repoLabel, type RepoRef } from "./repo-url.js";

export interface RemoteScanOptions {
  fetch?: FetchLike;
  githubToken?: string;
  maxDownloadBytes?: number;
  /** Look the dependencies up on npm and PyPI. On by default. */
  reputation?: boolean;
}

/** Everything a scan needs, collected up front so the scan itself can run offline. */
export interface CollectedRepo {
  files: ScannedFile[];
  missingFiles: string[];
  origin: RepoOrigin;
  label: string;
  extraFindings: Finding[];
}

export async function collectRepo(repo: RepoRef, commit: string | undefined, opts: RemoteScanOptions = {}): Promise<CollectedRepo> {
  const { files, missingFiles } = await fetchRepo(repo, commit, { ...opts, maxDownloadBytes: opts.maxDownloadBytes ?? 100 * 1024 * 1024 });
  const extraFindings = opts.reputation === false ? [] : await checkReputation(files, { fetch: opts.fetch });
  return {
    files,
    missingFiles,
    extraFindings,
    label: repoLabel(repo),
    origin: { host: repo.host, owner: repo.owner, repo: repo.repo, ...(commit ? { commit } : {}) },
  };
}

/** Download and scan a repo by link. Nothing is written to disk or executed. */
export async function scanRepo(repo: RepoRef, opts: RemoteScanOptions = {}): Promise<ScanReport> {
  const start = Date.now();
  const commit = await resolveCommit(repo, opts);
  const c = await collectRepo(repo, commit, opts);
  return scanFiles(c.files, "repo", c.label, { origin: c.origin, missingFiles: c.missingFiles, extraFindings: c.extraFindings }, start);
}

/** Read a ZIP, optionally asking the registries about its dependencies. */
export async function collectZip(data: Buffer, opts: { fetch?: FetchLike; reputation?: boolean } = {}): Promise<{ files: ScannedFile[]; extraFindings: Finding[] }> {
  const files = await readZipBuffer(data, resolveLimits());
  return { files, extraFindings: opts.reputation === false ? [] : await checkReputation(files, { fetch: opts.fetch }) };
}

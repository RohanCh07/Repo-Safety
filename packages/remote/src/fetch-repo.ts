import { isAutorunFile, readZipBuffer, resolveLimits, toScannedFile, type ScannedFile } from "@repo-safety/core";
import { SourceError } from "./errors.js";
import { hosts, type HostRequest } from "./hosts/index.js";
import { getCapped } from "./http.js";
import type { RepoRef } from "./repo-url.js";

const MAX_RECOVERED_FILES = 40;

export interface FetchedRepo {
  files: ScannedFile[];
  /** In the repo and in every `git clone`, but we couldn't get their contents. */
  missingFiles: string[];
}

/** Download a repo as an archive and read it in memory. Never runs `git`. */
export async function fetchRepo(repo: RepoRef, commit: string | undefined, req: HostRequest & { maxDownloadBytes: number }): Promise<FetchedRepo> {
  const zip = await downloadArchive(hosts[repo.host].archiveUrl(repo, commit), req);
  const files = await readZipBuffer(zip, resolveLimits());
  if (!leavesFilesOut(files)) return { files, missingFiles: [] };
  return recoverLeftOutFiles(repo, commit, files, req);
}

export async function downloadArchive(url: string, req: HostRequest & { maxDownloadBytes: number }): Promise<Buffer> {
  const res = await getCapped(url, { ...req, maxBytes: req.maxDownloadBytes, timeoutMs: 60_000 });
  if (res.status === 404) throw new SourceError("Repository or branch not found (private repos aren't supported yet).", 404);
  if (res.status !== 200) throw new SourceError(`Download failed (HTTP ${res.status}).`, 502);
  return res.body;
}

/** `export-ignore` in .gitattributes removes files from archives, but not from clones. */
function leavesFilesOut(files: ScannedFile[]): boolean {
  return files.some((f) => /(^|\/)\.gitattributes$/i.test(f.path) && (f.content === undefined || /\bexport-ignore\b/.test(f.content)));
}

/**
 * Compare the archive with the commit's real file list and fetch the left-out
 * files that could run by themselves, so export-ignore can't hide a trap.
 */
async function recoverLeftOutFiles(repo: RepoRef, commit: string | undefined, files: ScannedFile[], req: HostRequest): Promise<FetchedRepo> {
  const host = hosts[repo.host];
  const listed = commit && host.listFiles ? await host.listFiles(repo, commit, req).catch(() => undefined) : undefined;
  if (!listed) return { files, missingFiles: patternsFromGitattributes(files) };

  const have = new Set(files.map((f) => f.path));
  const missing = listed.filter((p) => !have.has(p));
  const wanted = missing.filter(isAutorunFile).slice(0, MAX_RECOVERED_FILES);
  const recovered = await Promise.all(
    wanted.map(async (path) => {
      if (!host.rawFileUrl) return undefined;
      const res = await getCapped(host.rawFileUrl(repo, commit!, path), { ...req, maxBytes: resolveLimits().maxSourceBytes }).catch(() => undefined);
      return res?.status === 200 ? toScannedFile(path, res.body) : undefined;
    }),
  );
  const got = recovered.filter((f) => f !== undefined);
  const gotPaths = new Set(got.map((f) => f.path));
  return { files: [...files, ...got], missingFiles: missing.filter((p) => !gotPaths.has(p)) };
}

/** Without a file list, the patterns themselves are the best description we have. */
function patternsFromGitattributes(files: ScannedFile[]): string[] {
  return files
    .filter((f) => /(^|\/)\.gitattributes$/i.test(f.path))
    .flatMap((f) => (f.content ?? "").split("\n"))
    .filter((l) => /^[^#\s]\S*\s.*\bexport-ignore\b/.test(l))
    .map((l) => {
      const pattern = l.split(/\s/)[0]!.replace(/^\/+/, "").replace(/\/\*{0,2}$/, "");
      // A folder such as ".vscode" stands for the auto-run files inside it.
      return /(^|\/)\.(vscode|devcontainer|idea|husky|claude|cursor|gemini)$/i.test(pattern) ? `${pattern}/*` : pattern;
    });
}

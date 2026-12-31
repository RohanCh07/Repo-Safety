import { readFile, stat } from "node:fs/promises";
import { readFolder, resolveLimits, scanFiles, scanFolder, scanZip, type ScanReport } from "@repo-safety/core";
import { checkReputation } from "./registry/reputation.js";
import { looksLikeRepoUrl, parseRepoUrl } from "./repo-url.js";
import { collectZip, scanRepo } from "./scan-repo.js";

export interface TargetOptions {
  /** Ask npm and PyPI about dependencies. Default: yes for links, no for files on this computer. */
  online?: boolean;
  githubToken?: string;
  label?: string;
}

/** Scan whatever a person points at: a repo link, a folder or a ZIP. */
export async function scanTarget(target: string, opts: TargetOptions = {}): Promise<ScanReport> {
  if (looksLikeRepoUrl(target)) return scanRepo(parseRepoUrl(target), { githubToken: opts.githubToken, reputation: opts.online ?? true });

  const st = await stat(target).catch(() => undefined);
  if (!st) throw new Error(`"${target}" is not a folder or ZIP on this computer. For a repo, use its full link, such as https://github.com/owner/repo.`);
  const label = opts.label ?? target;
  if (!opts.online) return st.isDirectory() ? scanFolder(target, { label }) : scanZip(target, { label });

  if (st.isDirectory()) {
    const files = await readFolder(target, resolveLimits());
    return scanFiles(files, "folder", label, { extraFindings: await checkReputation(files) });
  }
  const { files, extraFindings } = await collectZip(await readFile(target));
  return scanFiles(files, "zip", label, { extraFindings });
}

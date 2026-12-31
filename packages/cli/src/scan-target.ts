import { readFile, stat } from "node:fs/promises";
import { readFolder, resolveLimits, scanFiles, scanFolder, scanZip, type ScanReport } from "@repo-safety/core";
import { checkReputation, collectZip, looksLikeRepoUrl, parseRepoUrl, scanRepo } from "@repo-safety/remote";

/** Scan whatever the user typed: a repo link, a folder or a ZIP. */
export async function scanTarget(target: string, online: boolean | undefined): Promise<ScanReport> {
  if (looksLikeRepoUrl(target)) {
    return scanRepo(parseRepoUrl(target), { githubToken: process.env["GITHUB_TOKEN"], reputation: online ?? true });
  }
  const st = await stat(target).catch(() => undefined);
  if (!st) throw new Error(`"${target}" is not a folder or ZIP on this computer. For a repo, use its full link, such as https://github.com/owner/repo.`);
  if (!online) return st.isDirectory() ? scanFolder(target) : scanZip(target);

  if (st.isDirectory()) {
    const files = await readFolder(target, resolveLimits());
    return scanFiles(files, "folder", target, { extraFindings: await checkReputation(files) });
  }
  const { files, extraFindings } = await collectZip(await readFile(target));
  return scanFiles(files, "zip", target, { extraFindings });
}

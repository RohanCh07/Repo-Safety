import { scanFiles, type ScanReport } from "@repo-safety/core";
import { collectRepo, collectZip, type FetchLike } from "@repo-safety/remote";
import type { ScanInput, ScanSettings } from "./index.js";

/**
 * One complete scan. `onCollected` fires when the download is finished and
 * only offline analysis is left, so callers can apply a tighter time limit.
 */
export async function runScan(input: ScanInput, settings: ScanSettings, opts: { fetch?: FetchLike; onCollected?: () => void } = {}): Promise<ScanReport> {
  const start = Date.now();
  if (input.kind === "repo") {
    const c = await collectRepo(input.repo, input.commit, { ...settings, fetch: opts.fetch });
    opts.onCollected?.();
    return scanFiles(c.files, "repo", c.label, { origin: c.origin, missingFiles: c.missingFiles, extraFindings: c.extraFindings }, start);
  }
  const { files, extraFindings } = await collectZip(input.data, { reputation: settings.reputation, fetch: opts.fetch });
  opts.onCollected?.();
  return scanFiles(files, "zip", input.label, { extraFindings }, start);
}

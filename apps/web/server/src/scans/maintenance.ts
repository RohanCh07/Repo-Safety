import type { ScanStore } from "../storage/scans/index.js";
import { uploadKeyFor, type UploadStore } from "../storage/uploads/index.js";

const STUCK_AFTER_MS = 10 * 60_000;

/** Delete expired reports, and give up on scans whose worker disappeared, along with their uploads. */
export async function runMaintenance(scans: ScanStore, uploads: UploadStore, retentionDays: number, now = Date.now()): Promise<{ deleted: number; stuck: number }> {
  const deleted = await scans.deleteOlderThan(new Date(now - retentionDays * 86_400_000));
  const stuck = await scans.failStuck(new Date(now - STUCK_AFTER_MS), "The scan stopped before it finished. Please try again.");
  await Promise.all(stuck.map((id) => uploads.delete(uploadKeyFor(id))));
  return { deleted, stuck: stuck.length };
}

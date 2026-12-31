import { IngestError } from "@repo-safety/core";
import { SourceError } from "@repo-safety/remote";
import { ScanLimitError, type ScanInput, type Scanner } from "../scanner/index.js";
import type { ScanStore } from "../storage/scans/index.js";
import type { UploadStore } from "../storage/uploads/index.js";
import type { ScanJob } from "./model.js";

export interface ProcessorDeps {
  scans: ScanStore;
  uploads: UploadStore;
  scanner: Scanner;
  log?: (msg: string, extra?: Record<string, unknown>) => void;
}

/**
 * Run one scan job and save the outcome. Problems with the input end the
 * scan with a message for the user. Problems on our side are thrown, so the
 * queue can try again, until `lastAttempt`.
 */
export async function processScan(job: ScanJob, deps: ProcessorDeps, { lastAttempt = true } = {}): Promise<void> {
  const { scans, uploads, scanner, log } = deps;
  await scans.update(job.id, { status: "running" });
  let retry = false;
  try {
    const report = await scanner.scan(await loadInput(job, uploads));
    await scans.update(job.id, { status: "done", report });
    log?.("scan finished", { id: job.id, verdict: report.verdict, ms: report.stats.durationMs });
  } catch (err) {
    const message = messageForUser(err);
    log?.("scan failed", { id: job.id, error: (err as Error).message });
    if (!message && !lastAttempt) {
      retry = true;
      await scans.update(job.id, { status: "queued" });
      throw err;
    }
    await scans.update(job.id, { status: "failed", error: message ?? "The scan failed unexpectedly. Please try again." });
  } finally {
    // Uploads are deleted as soon as they have been scanned.
    if (job.kind === "upload" && !retry) await uploads.delete(job.uploadKey).catch((err: Error) => log?.("upload not deleted", { id: job.id, error: err.message }));
  }
}

async function loadInput(job: ScanJob, uploads: UploadStore): Promise<ScanInput> {
  if (job.kind === "repo") return { kind: "repo", repo: job.repo, ...(job.commit ? { commit: job.commit } : {}) };
  const data = await uploads.get(job.uploadKey);
  if (!data) throw new SourceError("The uploaded file has expired. Please upload it again.", 410);
  return { kind: "zip", data, label: job.fileName };
}

/** Undefined for errors that are our fault and say nothing useful to a user. */
function messageForUser(err: unknown): string | undefined {
  if (err instanceof IngestError) return `This project was rejected: ${err.message} Treat it as unsafe.`;
  if (err instanceof ScanLimitError) return `${err.message} Treat this project as unsafe.`;
  if (err instanceof SourceError) return err.message;
  return undefined;
}

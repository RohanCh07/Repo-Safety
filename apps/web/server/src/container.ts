import type { Config } from "./config.js";
import type { JobHandler, JobQueue } from "./queue/index.js";
import { InlineQueue } from "./queue/inline.js";
import type { Scanner } from "./scanner/index.js";
import { ThreadScanner } from "./scanner/thread.js";
import { processScan } from "./scans/processor.js";
import type { ScanStore } from "./storage/scans/index.js";
import { MemoryScanStore } from "./storage/scans/memory.js";
import type { UploadStore } from "./storage/uploads/index.js";
import { MemoryUploadStore } from "./storage/uploads/memory.js";

export interface Services {
  scans: ScanStore;
  uploads: UploadStore;
  scanner: Scanner;
}

type Log = (msg: string, extra?: Record<string, unknown>) => void;

/**
 * The one place that decides which implementation to use. Postgres, Redis and
 * S3 clients are only loaded when configured, so local dev starts instantly.
 */
export async function createServices(cfg: Config): Promise<Services> {
  if (!cfg.inlineWorker && (!cfg.databaseUrl || !cfg.s3)) {
    throw new Error("Separate workers need shared storage: set DATABASE_URL and S3_BUCKET, or REPO_SAFETY_INLINE_WORKER=1.");
  }
  const scans = cfg.databaseUrl ? await (await import("./storage/scans/postgres.js")).PgScanStore.connect(cfg.databaseUrl) : new MemoryScanStore();
  const uploads = cfg.s3 ? new (await import("./storage/uploads/s3.js")).S3UploadStore(cfg.s3) : new MemoryUploadStore();
  const scanner = new ThreadScanner(
    { githubToken: cfg.githubToken, maxDownloadBytes: cfg.maxDownloadBytes, reputation: cfg.reputation },
    { timeoutMs: cfg.scanTimeoutMs, memoryMb: cfg.scanMemoryMb },
  );
  return { scans, uploads, scanner };
}

export function createJobHandler(services: Services, log: Log): JobHandler {
  return (job, attempt) => processScan(job, { ...services, log }, attempt);
}

export async function createQueue(cfg: Config, services: Services, log: Log): Promise<JobQueue> {
  if (cfg.inlineWorker) return new InlineQueue(createJobHandler(services, log), { concurrency: cfg.workerConcurrency, maxQueued: cfg.maxQueuedScans });
  const { BullQueue } = await import("./queue/bullmq.js");
  return new BullQueue(cfg.redisUrl!, cfg.maxQueuedScans);
}

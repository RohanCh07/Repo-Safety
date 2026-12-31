import type { ScanJob } from "../scans/model.js";

export interface JobQueue {
  /** Rejects with QueueFullError when too many jobs are waiting. */
  enqueue(job: ScanJob): Promise<void>;
  close?(): Promise<void>;
}

/** Runs one job. Throwing means "try again" unless this was the last attempt. */
export type JobHandler = (job: ScanJob, attempt: { lastAttempt: boolean }) => Promise<void>;

export class QueueFullError extends Error {
  constructor() {
    super("We're busy right now. Please try again in a minute.");
    this.name = "QueueFullError";
  }
}

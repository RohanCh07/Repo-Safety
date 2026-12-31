import type { ScanJob } from "../scans/model.js";
import { QueueFullError, type JobHandler, type JobQueue } from "./index.js";

/** Runs jobs in the same process. For local dev, small deployments and tests. */
export class InlineQueue implements JobQueue {
  private readonly waiting: ScanJob[] = [];
  private readonly idleListeners: (() => void)[] = [];
  private active = 0;

  constructor(
    private readonly run: JobHandler,
    private readonly opts: { concurrency?: number; maxQueued?: number } = {},
  ) {}

  async enqueue(job: ScanJob) {
    if (this.waiting.length >= (this.opts.maxQueued ?? 500)) throw new QueueFullError();
    this.waiting.push(job);
    this.next();
  }

  /** Resolves once every queued job has finished. */
  idle(): Promise<void> {
    if (this.active === 0 && this.waiting.length === 0) return Promise.resolve();
    return new Promise((resolve) => this.idleListeners.push(resolve));
  }

  close() {
    this.waiting.length = 0;
    return this.idle();
  }

  private next() {
    while (this.active < (this.opts.concurrency ?? 2) && this.waiting.length) {
      const job = this.waiting.shift()!;
      this.active++;
      void this.run(job, { lastAttempt: true })
        .catch(() => undefined)
        .finally(() => {
          this.active--;
          this.next();
          if (this.active === 0 && this.waiting.length === 0) for (const done of this.idleListeners.splice(0)) done();
        });
    }
  }
}

import { Queue, Worker } from "bullmq";
import type { ScanJob } from "../scans/model.js";
import { QueueFullError, type JobHandler, type JobQueue } from "./index.js";

export const QUEUE_NAME = "repo-safety-scans";
const ATTEMPTS = 2;

export function redisConnection(url: string) {
  const u = new URL(url);
  return {
    host: u.hostname,
    port: Number(u.port || 6379),
    ...(u.password ? { password: decodeURIComponent(u.password) } : {}),
    ...(u.username ? { username: decodeURIComponent(u.username) } : {}),
    ...(/^\/\d+$/.test(u.pathname) ? { db: Number(u.pathname.slice(1)) } : {}),
    ...(u.protocol === "rediss:" ? { tls: {} } : {}),
    maxRetriesPerRequest: null,
  };
}

/** Queue backed by Redis. Jobs are run by separate worker processes. */
export class BullQueue implements JobQueue {
  private readonly queue: Queue;

  constructor(
    redisUrl: string,
    private readonly maxQueued = 500,
  ) {
    this.queue = new Queue(QUEUE_NAME, { connection: redisConnection(redisUrl) });
  }

  async enqueue(job: ScanJob) {
    if ((await this.queue.getWaitingCount()) >= this.maxQueued) throw new QueueFullError();
    await this.queue.add("scan", job, {
      jobId: job.id,
      attempts: ATTEMPTS,
      backoff: { type: "exponential", delay: 2000 },
      removeOnComplete: 1000,
      removeOnFail: 1000,
    });
  }

  async close() {
    await this.queue.close();
  }
}

/** Take jobs from the queue. Add capacity by running more worker processes. */
export function startBullWorker(redisUrl: string, run: JobHandler, concurrency: number): Worker<ScanJob> {
  return new Worker<ScanJob>(QUEUE_NAME, (job) => run(job.data, { lastAttempt: job.attemptsMade + 1 >= (job.opts.attempts ?? 1) }), {
    connection: redisConnection(redisUrl),
    concurrency,
    lockDuration: 180_000,
  });
}

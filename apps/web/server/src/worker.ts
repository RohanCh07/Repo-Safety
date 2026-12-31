import { loadConfig } from "./config.js";
import { createJobHandler, createServices } from "./container.js";
import { startBullWorker } from "./queue/bullmq.js";
import { onShutdown } from "./shutdown.js";

const cfg = loadConfig();
if (!cfg.redisUrl) throw new Error("REDIS_URL is required for the worker.");
const log = (msg: string, extra?: Record<string, unknown>) => console.log(JSON.stringify({ msg, ...extra }));

const services = await createServices({ ...cfg, inlineWorker: false });
const worker = startBullWorker(cfg.redisUrl, createJobHandler(services, log), cfg.workerConcurrency);
worker.on("failed", (job, err) => log("job failed", { id: job?.id, error: err.message }));
worker.on("error", (err) => log("worker error", { error: err.message }));
log("worker ready", { concurrency: cfg.workerConcurrency });

onShutdown(async () => {
  await worker.close(); // finish running scans first
  await services.scans.close();
});

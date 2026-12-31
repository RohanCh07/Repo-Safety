import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig } from "./config.js";
import { createQueue, createServices } from "./container.js";
import { buildApp } from "./http/app.js";
import { redisConnection } from "./queue/bullmq.js";
import { runMaintenance } from "./scans/maintenance.js";
import { ScanService } from "./scans/service.js";
import { onShutdown } from "./shutdown.js";

const cfg = loadConfig();
const log = (msg: string, extra?: Record<string, unknown>) => console.log(JSON.stringify({ msg, ...extra }));

const services = await createServices(cfg);
const queue = await createQueue(cfg, services, log);
const service = new ScanService({ scans: services.scans, uploads: services.uploads, queue, githubToken: cfg.githubToken });
const redis = cfg.redisUrl ? new (await import("ioredis")).Redis({ ...redisConnection(cfg.redisUrl), maxRetriesPerRequest: 1, enableOfflineQueue: false }) : undefined;
redis?.on("error", (err: Error) => log("redis error", { error: err.message }));

const app = await buildApp({
  service,
  scans: services.scans,
  redis,
  publicDir: process.env.PUBLIC_DIR ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../frontend/dist"),
  publicBaseUrl: cfg.publicBaseUrl,
  trustProxy: cfg.trustProxy,
  maxUploadBytes: cfg.maxUploadBytes,
  rateLimitPerMinute: cfg.rateLimitPerMinute,
  logger: true,
});

const maintain = () =>
  runMaintenance(services.scans, services.uploads, cfg.reportRetentionDays)
    .then((r) => (r.deleted || r.stuck) && app.log.info(r, "maintenance"))
    .catch((err) => app.log.error(err));
const timer = setInterval(maintain, 5 * 60_000);
void maintain();

onShutdown(async () => {
  clearInterval(timer);
  await app.close(); // finish open requests first
  await queue.close?.();
  redis?.disconnect();
  await services.scans.close();
});

await app.listen({ port: cfg.port, host: cfg.host });
app.log.info(cfg.inlineWorker ? "Scans run inside the API process." : "Scans are queued in Redis for separate workers.");
if (!cfg.githubToken) app.log.warn("GITHUB_TOKEN is not set: GitHub allows only 60 API calls per hour without one.");

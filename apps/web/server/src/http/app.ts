import multipart from "@fastify/multipart";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyInstance } from "fastify";
import type { ScanService } from "../scans/service.js";
import type { ScanStore } from "../storage/scans/index.js";
import { registerErrors } from "./errors.js";
import { commandRoutes } from "./routes/commands.js";
import { healthRoutes } from "./routes/health.js";
import { pageRoutes } from "./routes/pages.js";
import { scanRoutes } from "./routes/scans.js";
import { rateLimitKey, registerSecurityHeaders } from "./security.js";

export interface AppOptions {
  service: ScanService;
  scans: ScanStore;
  maxUploadBytes: number;
  rateLimitPerMinute: number;
  publicBaseUrl?: string;
  trustProxy?: boolean | number | string[];
  /** ioredis client, so all API processes share one rate limit. */
  redis?: unknown;
  /** Folder with the built frontend. Omit to serve the API only. */
  publicDir?: string;
  logger?: boolean;
}

export async function buildApp(opts: AppOptions): Promise<FastifyInstance> {
  const baseUrl = opts.publicBaseUrl ?? "http://localhost:8080";
  const app = Fastify({ logger: opts.logger ?? false, bodyLimit: 32 * 1024, trustProxy: trustProxy(opts.trustProxy ?? false) });

  registerErrors(app, opts.maxUploadBytes);
  registerSecurityHeaders(app, baseUrl.startsWith("https://"));
  await app.register(rateLimit, {
    global: false,
    keyGenerator: (req) => rateLimitKey(req.ip),
    ...(opts.redis ? { redis: opts.redis, nameSpace: "repo-safety-rl-", skipOnError: true } : {}),
  });
  await app.register(multipart, { limits: { fileSize: opts.maxUploadBytes, files: 1, fields: 0, parts: 2 } });

  const limited = { config: { rateLimit: { max: opts.rateLimitPerMinute, timeWindow: "1 minute" } } };
  healthRoutes(app, opts.scans);
  scanRoutes(app, opts.service, limited, opts.maxUploadBytes);
  commandRoutes(app, limited);
  if (opts.publicDir) await pageRoutes(app, opts.service, opts.publicDir, baseUrl);
  return app;
}

/** A number means "this many proxies stand in front of us". */
function trustProxy(value: boolean | number | string[]) {
  return typeof value === "number" ? (_address: string, hop: number) => hop < value : value;
}

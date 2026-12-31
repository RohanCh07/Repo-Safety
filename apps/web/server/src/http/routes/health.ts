import { VERSION } from "@repo-safety/core";
import type { FastifyInstance } from "fastify";
import type { ScanStore } from "../../storage/scans/index.js";

export function healthRoutes(app: FastifyInstance, scans: ScanStore) {
  /** The process is up. */
  app.get("/api/health", async () => ({ ok: true, engine: VERSION }));
  /** The process can do its job. Point load balancers here. */
  app.get("/api/ready", async (_req, reply) => {
    try {
      await scans.ping();
      return { ok: true };
    } catch {
      return reply.status(503).send({ ok: false });
    }
  });
}

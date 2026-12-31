import { SourceError } from "@repo-safety/remote";
import type { FastifyInstance } from "fastify";
import { QueueFullError } from "../queue/index.js";

/** Turn errors into JSON. Details of our own failures are logged, not shown. */
export function registerErrors(app: FastifyInstance, maxUploadBytes: number) {
  app.setErrorHandler((err: Error & { statusCode?: number; code?: string }, _req, reply) => {
    if (err instanceof SourceError) return reply.status(err.status).send({ error: err.message });
    if (err instanceof QueueFullError) return reply.status(503).header("retry-after", "60").send({ error: err.message });
    if (err.code === "FST_REQ_FILE_TOO_LARGE") return reply.status(413).send({ error: `File is larger than ${Math.round(maxUploadBytes / 1048576)} MB.` });
    if (err.statusCode === 429) return reply.status(429).send({ error: "Too many scans from your address. Please wait a minute and try again." });
    if (err.statusCode && err.statusCode < 500) return reply.status(err.statusCode).send({ error: err.message });
    app.log.error(err);
    return reply.status(500).send({ error: "Something went wrong on our side. Please try again." });
  });
}

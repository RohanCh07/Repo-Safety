import { parseRepoUrl, SourceError } from "@repo-safety/remote";
import type { FastifyInstance, RouteShorthandOptions } from "fastify";
import type { ScanService } from "../../scans/service.js";
import { badgeView, scanView } from "../views.js";

const SCAN_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

export function scanRoutes(app: FastifyInstance, service: ScanService, limited: RouteShorthandOptions, maxUploadBytes: number) {
  app.post<{ Body: { url?: unknown } | null }>("/api/scans", limited, async (req, reply) => {
    const url = typeof req.body?.url === "string" ? req.body.url : "";
    if (!url) throw new SourceError('Send a JSON body like {"url": "https://github.com/owner/repo"}.');
    const { record, reused } = await service.scanRepo(parseRepoUrl(url));
    return reply.status(reused ? 200 : 202).send({ ...scanView(record), cached: reused });
  });

  app.post("/api/scans/upload", limited, async (req, reply) => {
    const file = await req.file();
    if (!file) throw new SourceError('Attach a .zip file in a field named "file".');
    if (!/\.zip$/i.test(file.filename)) throw new SourceError("Only .zip files are supported.");
    const data = await file.toBuffer();
    if (file.file.truncated) throw new SourceError(`File is larger than ${Math.round(maxUploadBytes / 1048576)} MB.`, 413);
    return reply.status(202).send(scanView(await service.scanUpload(file.filename, data)));
  });

  app.get<{ Params: { id: string } }>("/api/scans/:id", async (req, reply) => {
    const record = SCAN_ID.test(req.params.id) ? await service.get(req.params.id) : undefined;
    if (!record) return reply.status(404).send({ error: "Scan not found or expired." });
    // A finished report never changes, so browsers don't need to ask again.
    reply.header("cache-control", record.status === "done" ? "private, max-age=3600" : "no-store");
    return scanView(record);
  });

  /** Verdict for the current commit of a repo; starts a scan when there is none. */
  app.get<{ Params: { host: string; "*": string }; Querystring: { ref?: string } }>("/api/repos/:host/*", limited, async (req, reply) => {
    const domain = ({ github: "github.com", gitlab: "gitlab.com", bitbucket: "bitbucket.org" } as Record<string, string>)[req.params.host];
    if (!domain) throw new SourceError("Unsupported host.");
    const repo = parseRepoUrl(`https://${domain}/${req.params["*"]}`);
    if (typeof req.query.ref === "string" && req.query.ref) {
      repo.ref = parseRepoUrl(`https://github.com/a/b/tree/${encodeURIComponent(req.query.ref)}`).ref;
    }
    const { record } = await service.scanRepo(repo, { reuseFailed: true });
    reply.header("cache-control", "no-store");
    return badgeView(record);
  });
}

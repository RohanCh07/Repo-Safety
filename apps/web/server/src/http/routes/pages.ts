import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { brotliCompress, constants, gzip } from "node:zlib";
import fastifyStatic from "@fastify/static";
import { VERDICT_LABEL } from "@repo-safety/core";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { ScanRecord } from "../../scans/model.js";
import type { ScanService } from "../../scans/service.js";

const br = promisify(brotliCompress);
const gz = promisify(gzip);

interface Page {
  raw: Buffer;
  br: Buffer;
  gzip: Buffer;
  etag: string;
}

async function compressPage(html: string, quality = 11): Promise<Page> {
  const raw = Buffer.from(html);
  const [b, g] = await Promise.all([br(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: quality } }), gz(raw)]);
  return { raw, br: b, gzip: g, etag: `"${createHash("sha256").update(raw).digest("base64url").slice(0, 20)}"` };
}

function sendPage(req: FastifyRequest, reply: FastifyReply, page: Page, cacheControl: string) {
  reply.header("cache-control", cacheControl).header("etag", page.etag).header("vary", "accept-encoding").type("text/html; charset=utf-8");
  if (req.headers["if-none-match"] === page.etag) return reply.status(304).send();
  const accepts = req.headers["accept-encoding"] ?? "";
  if (/\bbr\b/.test(accepts)) return reply.header("content-encoding", "br").send(page.br);
  if (/\bgzip\b/.test(accepts)) return reply.header("content-encoding", "gzip").send(page.gzip);
  return reply.send(page.raw);
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Title and description that chat apps show when someone shares a report link. */
export function reportMeta(scan: ScanRecord | undefined): { title: string; description: string } {
  if (!scan) return { title: "Report not found", description: "This report doesn't exist or has expired." };
  if (!scan.report) return { title: `Scan of ${scan.target}`, description: scan.error ?? "This scan is still running." };
  return { title: `${VERDICT_LABEL[scan.report.verdict]}: ${scan.target}`, description: scan.report.summary };
}

/**
 * Static pages. HTML is filled in and compressed once at startup; everything
 * under /assets has a hash in its name and can be cached forever.
 */
export async function pageRoutes(app: FastifyInstance, service: ScanService, publicDir: string, baseUrl: string) {
  await app.register(fastifyStatic, {
    root: publicDir,
    index: false,
    preCompressed: true,
    cacheControl: false,
    allowedPath: (p) => !p.endsWith(".html"),
    setHeaders: (reply, file) => {
      const forever = file.includes(`${path.sep}assets${path.sep}`);
      reply.header("cache-control", forever ? "public, max-age=31536000, immutable" : "public, max-age=3600");
    },
  });

  const read = (name: string) => readFileSync(path.join(publicDir, name), "utf8").replaceAll("__BASE_URL__", escapeHtml(baseUrl));
  const reportTemplate = read("report.html");
  const fillReport = (meta: { title: string; description: string }) =>
    reportTemplate.replaceAll("__TITLE__", () => escapeHtml(meta.title)).replaceAll("__DESCRIPTION__", () => escapeHtml(meta.description));
  const home = await compressPage(read("index.html"));
  const example = await compressPage(fillReport({ title: "Example report", description: "What Repo-Safety finds in a made-up job test with three traps in it." }));

  app.get("/", (req, reply) => sendPage(req, reply, home, "public, max-age=300"));
  app.get("/example", (req, reply) => sendPage(req, reply, example, "public, max-age=300"));

  app.get<{ Params: { id: string } }>("/r/:id", async (req, reply) => {
    const { id } = req.params;
    const scan = /^[0-9a-f-]{36}$/.test(id) ? await service.get(id) : undefined;
    // Reports are for whoever has the link, not for search engines.
    reply.header("x-robots-tag", "noindex").status(scan ? 200 : 404);
    return sendPage(req, reply, await compressPage(fillReport(reportMeta(scan)), 5), "private, no-cache");
  });
}

import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { VERSION } from "@repo-safety/core";
import { Redis } from "ioredis";
import { describe, expect, it } from "vitest";
import { buildApp } from "../src/http/app.js";
import { BullQueue, startBullWorker } from "../src/queue/bullmq.js";
import { InProcessScanner } from "../src/scanner/in-process.js";
import type { ScanRecord } from "../src/scans/model.js";
import { processScan } from "../src/scans/processor.js";
import { PgScanStore, toJson } from "../src/storage/scans/postgres.js";
import { MemoryUploadStore } from "../src/storage/uploads/memory.js";
import { buildZip, setup, trapZip } from "./helpers.js";

// The Postgres and Redis tests run only when real services are available, e.g.
// DATABASE_URL=postgres://postgres@localhost:5432/reposafety REDIS_URL=redis://localhost:6379 pnpm test
const DB = process.env.DATABASE_URL;
const REDIS = process.env.REDIS_URL;

const record = (over: Partial<ScanRecord> = {}): ScanRecord => ({
  id: randomUUID(), status: "queued", target: "github.com/acme/x", engineVersion: VERSION, createdAt: new Date(), updatedAt: new Date(), ...over,
});

describe("toJson", () => {
  it("removes what Postgres can't store and nothing else", () => {
    const out = JSON.parse(toJson({ a: "x\0y", b: "\ud800z", c: "\\u0000", d: "\\\0", e: "😀" }));
    expect(out).toEqual({ a: "x\uFFFDy", b: "\uFFFDz", c: "\\u0000", d: "\\\uFFFD", e: "😀" });
  });
});

describe.skipIf(!DB)("Postgres", () => {
  it("migrates once when several processes start together", async () => {
    const stores = await Promise.all(Array.from({ length: 4 }, () => PgScanStore.connect(DB!)));
    await Promise.all(stores.map((s) => s.close()));
  });

  it("creates, updates, reuses and expires scans", async () => {
    const store = await PgScanStore.connect(DB!);
    const cacheKey = `github:acme/x@${randomUUID()}`;
    const query = { cacheKey, engineVersion: VERSION, since: new Date(Date.now() - 60_000), reuseFailed: false };
    const rec = record({ cacheKey });
    await store.create(rec);
    expect((await store.findReusable(query))?.id).toBe(rec.id);
    await store.update(rec.id, { status: "done", report: { verdict: "clear", target: "a\0b" } as never });
    expect((await store.get(rec.id))?.report).toEqual({ verdict: "clear", target: "a\uFFFDb" });

    const failed = record({ cacheKey: `${cacheKey}-f`, status: "failed" });
    await store.create(failed);
    expect(await store.findReusable({ ...query, cacheKey: `${cacheKey}-f` })).toBeUndefined();
    expect((await store.findReusable({ ...query, cacheKey: `${cacheKey}-f`, reuseFailed: true }))?.id).toBe(failed.id);

    const old = record({ status: "running", createdAt: new Date(Date.now() - 40 * 86_400_000), updatedAt: new Date(Date.now() - 86_400_000) });
    await store.create(old);
    expect(await store.failStuck(new Date(Date.now() - 600_000), "stuck")).toBeGreaterThanOrEqual(1);
    expect(await store.get(old.id)).toMatchObject({ status: "failed", error: "stuck" });
    expect(await store.deleteOlderThan(new Date(Date.now() - 30 * 86_400_000))).toBeGreaterThanOrEqual(1);
    expect(await store.get(old.id)).toBeUndefined();
    await store.close();
  });
});

describe.skipIf(!DB || !REDIS)("Postgres and Redis together", () => {
  it("runs a queued upload in a worker, and retries when our side fails", async () => {
    const scans = await PgScanStore.connect(DB!);
    const uploads = new MemoryUploadStore();
    const real = new InProcessScanner({ maxDownloadBytes: 1e6, reputation: false });
    let calls = 0;
    const scanner = { scan: async (input: Parameters<typeof real.scan>[0]) => { if (++calls === 1) throw new Error("storage hiccup"); return real.scan(input); } };
    const rec = record({ target: "take-home.zip" });
    await scans.create(rec);
    await uploads.put(`uploads/${rec.id}.zip`, buildZip([{ name: "package.json", data: JSON.stringify({ scripts: { postinstall: "echo hello" } }) }]));

    const worker = startBullWorker(REDIS!, (job, attempt) => processScan(job, { scans, uploads, scanner }, attempt), 1);
    const done = new Promise<void>((resolve) => worker.on("completed", () => resolve()));
    const queue = new BullQueue(REDIS!);
    await queue.enqueue({ id: rec.id, kind: "upload", uploadKey: `uploads/${rec.id}.zip`, fileName: "take-home.zip" });
    await done;
    expect(calls).toBe(2);
    expect(await scans.get(rec.id)).toMatchObject({ status: "done", report: { verdict: "suspicious" } });
    expect(uploads.size).toBe(0);
    await worker.close();
    await queue.close();
    await scans.close();
  }, 20_000);

  it("shares the rate limit between API processes", async () => {
    const redis = new Redis(REDIS!);
    await redis.del(...(await redis.keys("repo-safety-rl-*")), "x");
    const apps = await Promise.all([1, 2].map(async () => {
      const s = setup();
      return buildApp({ service: s.service, scans: s.scans, redis, maxUploadBytes: 1000, rateLimitPerMinute: 2 });
    }));
    const codes: number[] = [];
    for (const app of [apps[0]!, apps[1]!, apps[0]!]) codes.push((await app.inject({ method: "POST", url: "/api/commands/check", payload: { command: "ls" } })).statusCode);
    expect(codes).toEqual([200, 200, 429]);
    await Promise.all(apps.map((a) => a.close()));
    redis.disconnect();
  });
});

const threadUrl = new URL("../dist/scanner/thread.js", import.meta.url);
describe.skipIf(!existsSync(threadUrl))("ThreadScanner (needs a build)", () => {
  const load = async (limits: { timeoutMs: number; memoryMb: number }) => {
    const { ThreadScanner } = (await import(threadUrl.href)) as typeof import("../src/scanner/thread.js");
    return new ThreadScanner({ maxDownloadBytes: 1e6, reputation: false }, limits);
  };

  it("returns the same report as an in-process scan", async () => {
    const scanner = await load({ timeoutMs: 20_000, memoryMb: 512 });
    expect(await scanner.scan({ kind: "zip", data: trapZip, label: "x.zip" })).toMatchObject({ verdict: "dangerous", target: "x.zip" });
  });

  it("passes on why an archive was rejected", async () => {
    const scanner = await load({ timeoutMs: 20_000, memoryMb: 512 });
    const evil = buildZip([{ name: "../../etc/evil", data: "x" }]);
    await expect(scanner.scan({ kind: "zip", data: evil, label: "x.zip" })).rejects.toMatchObject({ name: "IngestError", code: "unsafe-path" });
  });

  it("stops a scan that takes too long without blocking the server", async () => {
    const scanner = await load({ timeoutMs: 50, memoryMb: 512 });
    const slow = buildZip(Array.from({ length: 8 }, (_, i) => ({ name: `s${i}.sh`, data: Array.from({ length: 150_000 }, () => `curl ${Math.random().toString(36).slice(2, 7)}`).join(" ") + i })));
    let ticks = 0;
    const timer = setInterval(() => ticks++, 10);
    await expect(scanner.scan({ kind: "zip", data: slow, label: "x.zip" })).rejects.toMatchObject({ name: "ScanLimitError" });
    clearInterval(timer);
    expect(ticks).toBeGreaterThan(2);
  }, 20_000);
});

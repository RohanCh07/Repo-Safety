import { afterEach, describe, expect, it, vi } from "vitest";
import { ScanLimitError, type Scanner } from "../src/scanner/index.js";
import { runMaintenance } from "../src/scans/maintenance.js";
import { processScan } from "../src/scans/processor.js";
import { uploadKeyFor } from "../src/storage/uploads/index.js";
import { setup, trapZip } from "./helpers.js";

const repo = { host: "github", owner: "acme", repo: "take-home" } as const;
afterEach(() => vi.useRealTimers());

describe("reusing scans", () => {
  it("reuses the report for the same commit and scans again after a push", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { service, queue, github } = setup();
    const first = await service.scanRepo(repo);
    await queue.idle();
    vi.setSystemTime(Date.now() + 60_000);
    expect(await service.scanRepo(repo)).toMatchObject({ reused: true, record: { id: first.record.id } });

    github.head = "b".repeat(40); // someone pushes a trap one minute later
    vi.setSystemTime(Date.now() + 60_000);
    const afterPush = await service.scanRepo(repo);
    expect(afterPush.reused).toBe(false);
    expect(afterPush.record.id).not.toBe(first.record.id);
  });

  it("starts one scan when many people ask at once", async () => {
    const { service, queue, github } = setup();
    const all = await Promise.all(Array.from({ length: 20 }, () => service.scanRepo(repo)));
    await queue.idle();
    expect(new Set(all.map((s) => s.record.id)).size).toBe(1);
    expect(github.downloads).toBe(1);
  });

  it("looks up the head commit once for a busy page", async () => {
    const { service, github } = setup();
    for (let i = 0; i < 5; i++) await service.scanRepo(repo);
    expect(github.commitCalls).toBe(1);
  });

  it("only reuses briefly when the commit is unknown", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const { service, queue, github } = setup();
    github.apiStatus = 500;
    const first = await service.scanRepo(repo);
    await queue.idle();
    expect((await service.scanRepo(repo)).record.id).toBe(first.record.id);
    vi.setSystemTime(Date.now() + 6 * 60_000);
    expect((await service.scanRepo(repo)).record.id).not.toBe(first.record.id);
  });

  it("retries a failed scan for people, but not for badges", async () => {
    const { service, queue } = setup({ fetch: async (url) => new Response(url.includes("api.github.com") ? "a".repeat(40) : null, { status: url.includes("api.github.com") ? 200 : 500 }) });
    const first = await service.scanRepo(repo);
    await queue.idle();
    expect((await service.scanRepo(repo, { reuseFailed: true })).record.id).toBe(first.record.id);
    expect((await service.scanRepo(repo)).record.id).not.toBe(first.record.id);
  });
});

describe("processing", () => {
  const failing = (err: Error): Scanner => ({ scan: async () => { throw err; } });
  const upload = async (scanner: Scanner, lastAttempt: boolean) => {
    const s = setup({ scanner });
    const record = { id: "1", status: "queued" as const, target: "x.zip", engineVersion: "1", createdAt: new Date(), updatedAt: new Date() };
    await s.scans.create(record);
    await s.uploads.put("k", trapZip);
    const outcome = await processScan({ id: "1", kind: "upload", uploadKey: "k", fileName: "x.zip" }, s, { lastAttempt }).then(() => "ok", (e: Error) => e.message);
    return { outcome, scan: (await s.scans.get("1"))!, uploads: s.uploads.size };
  };

  it("keeps the upload and tries again when the problem is on our side", async () => {
    expect(await upload(failing(new Error("connection lost")), false)).toMatchObject({ outcome: "connection lost", scan: { status: "queued" }, uploads: 1 });
    expect(await upload(failing(new Error("connection lost")), true)).toMatchObject({ outcome: "ok", scan: { status: "failed", error: expect.stringMatching(/unexpectedly/) }, uploads: 0 });
  });

  it("doesn't retry hostile input, and says to treat it as unsafe", async () => {
    const r = await upload(failing(new ScanLimitError("The scan took too long.")), false);
    expect(r).toMatchObject({ outcome: "ok", scan: { status: "failed", error: "The scan took too long. Treat this project as unsafe." }, uploads: 0 });
  });
});

describe("limits and cleanup", () => {
  it("refuses new scans when too many are waiting", async () => {
    const { service } = setup({ scanner: { scan: () => new Promise(() => undefined) }, maxQueued: 1 });
    await service.scanUpload("a.zip", trapZip);
    await service.scanUpload("b.zip", trapZip);
    await service.scanUpload("c.zip", trapZip);
    await expect(service.scanUpload("d.zip", trapZip)).rejects.toThrow(/busy/);
  });

  it("gives up on stuck scans and deletes old reports", async () => {
    const { scans, uploads } = setup();
    await uploads.put(uploadKeyFor("stuck"), trapZip);
    const at = (minutes: number) => new Date(Date.now() - minutes * 60_000);
    const base = { status: "running" as const, target: "x", engineVersion: "1" };
    await scans.create({ ...base, id: "stuck", createdAt: at(20), updatedAt: at(20) });
    await scans.create({ ...base, id: "busy", createdAt: at(20), updatedAt: at(1) });
    await scans.create({ ...base, id: "old", status: "done", createdAt: at(60 * 24 * 31), updatedAt: at(60 * 24 * 31) });
    expect(await runMaintenance(scans, uploads, 30)).toEqual({ deleted: 1, stuck: 1 });
    expect((await scans.get("stuck"))?.status).toBe("failed");
    expect(await uploads.get(uploadKeyFor("stuck"))).toBeUndefined();
    expect((await scans.get("busy"))?.status).toBe("running");
  });
});

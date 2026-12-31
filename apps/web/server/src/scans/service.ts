import { randomUUID } from "node:crypto";
import path from "node:path";
import { VERSION } from "@repo-safety/core";
import { repoKey, repoLabel, resolveCommit, SourceError, type FetchLike, type RepoRef } from "@repo-safety/remote";
import type { JobQueue } from "../queue/index.js";
import type { ScanStore } from "../storage/scans/index.js";
import { uploadKeyFor, type UploadStore } from "../storage/uploads/index.js";
import type { ScanJob, ScanRecord } from "./model.js";

const MINUTE = 60_000;
/** Same commit, same engine: only registry facts can change, so refresh daily. */
const REUSE_COMMIT_MS = 24 * 60 * MINUTE;
/** The host didn't tell us the commit, so the branch may have moved since. */
const REUSE_UNKNOWN_COMMIT_MS = 5 * MINUTE;
/** How long a looked-up branch head is trusted. Keeps a busy page from asking GitHub every time. */
const HEAD_TTL_MS = 30_000;
const MAX_HEADS = 5000;

export interface ScanServiceDeps {
  scans: ScanStore;
  uploads: UploadStore;
  queue: JobQueue;
  githubToken?: string;
  fetch?: FetchLike;
}

/** Everything the HTTP layer can ask for. Knows nothing about HTTP. */
export class ScanService {
  private readonly heads = new Map<string, { commit: string | undefined; at: number }>();
  private readonly starting = new Map<string, Promise<{ record: ScanRecord; reused: boolean }>>();

  constructor(private readonly deps: ScanServiceDeps) {}

  get(id: string): Promise<ScanRecord | undefined> {
    return this.deps.scans.get(id);
  }

  /**
   * Scan a repo, or return the scan that already covers this exact commit.
   * Reuse is tied to the commit, so a push always leads to a new scan.
   */
  async scanRepo(repo: RepoRef, opts: { reuseFailed?: boolean } = {}): Promise<{ record: ScanRecord; reused: boolean }> {
    const commit = await this.head(repo);
    const cacheKey = commit ? `${repoKey(repo)}@${commit}` : `${repoKey(repo)}#${repo.ref ?? "HEAD"}`;
    // Many people opening the same page at once should cause one scan.
    const running = this.starting.get(cacheKey);
    if (running) return running;
    const start = this.reuseOrStart(repo, commit, cacheKey, opts.reuseFailed ?? false).finally(() => this.starting.delete(cacheKey));
    this.starting.set(cacheKey, start);
    return start;
  }

  async scanUpload(fileName: string, data: Buffer): Promise<ScanRecord> {
    const name = path.basename(fileName || "upload.zip").replace(/[^\w.@ -]/g, "_").slice(0, 120);
    if (!/\.zip$/i.test(name)) throw new SourceError("Only .zip files are supported.");
    const record = newRecord(name);
    const uploadKey = uploadKeyFor(record.id);
    await this.deps.uploads.put(uploadKey, data);
    try {
      return await this.enqueue(record, { id: record.id, kind: "upload", uploadKey, fileName: name });
    } catch (err) {
      await this.deps.uploads.delete(uploadKey).catch(() => undefined);
      throw err;
    }
  }

  private async reuseOrStart(repo: RepoRef, commit: string | undefined, cacheKey: string, reuseFailed: boolean) {
    const since = new Date(Date.now() - (commit ? REUSE_COMMIT_MS : REUSE_UNKNOWN_COMMIT_MS));
    const existing = await this.deps.scans.findReusable({ cacheKey, engineVersion: VERSION, since, reuseFailed });
    if (existing) return { record: existing, reused: true };
    const record = newRecord(repoLabel(repo), cacheKey);
    return { record: await this.enqueue(record, { id: record.id, kind: "repo", repo, ...(commit ? { commit } : {}) }), reused: false };
  }

  private async enqueue(record: ScanRecord, job: ScanJob): Promise<ScanRecord> {
    await this.deps.scans.create(record);
    try {
      await this.deps.queue.enqueue(job);
    } catch (err) {
      await this.deps.scans.update(record.id, { status: "failed", error: "The scan could not be started. Please try again." });
      throw err;
    }
    return record;
  }

  private async head(repo: RepoRef): Promise<string | undefined> {
    const key = `${repoKey(repo)}#${repo.ref ?? "HEAD"}`;
    const known = this.heads.get(key);
    if (known && Date.now() - known.at < HEAD_TTL_MS) return known.commit;
    const commit = await resolveCommit(repo, { fetch: this.deps.fetch, githubToken: this.deps.githubToken });
    this.heads.delete(key);
    this.heads.set(key, { commit, at: Date.now() });
    if (this.heads.size > MAX_HEADS) this.heads.delete(this.heads.keys().next().value!);
    return commit;
  }
}

function newRecord(target: string, cacheKey?: string): ScanRecord {
  const now = new Date();
  return { id: randomUUID(), status: "queued", target, engineVersion: VERSION, createdAt: now, updatedAt: now, ...(cacheKey ? { cacheKey } : {}) };
}

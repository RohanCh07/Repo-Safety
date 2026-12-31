import type { ScanRecord } from "../../scans/model.js";
import type { ReuseQuery, ScanStore } from "./index.js";

/** Keeps scans in this process. For local dev and tests; lost on restart. */
export class MemoryScanStore implements ScanStore {
  private readonly rows = new Map<string, ScanRecord>();

  constructor(private readonly maxRows = 2000) {}

  async create(rec: ScanRecord) {
    this.rows.set(rec.id, structuredClone(rec));
    if (this.rows.size > this.maxRows) this.rows.delete(this.rows.keys().next().value!);
  }

  async get(id: string) {
    const r = this.rows.get(id);
    return r && structuredClone(r);
  }

  async update(id: string, patch: Partial<ScanRecord>) {
    const r = this.rows.get(id);
    if (r) Object.assign(r, structuredClone(patch), { updatedAt: new Date() });
  }

  async findReusable({ cacheKey, engineVersion, since, reuseFailed }: ReuseQuery) {
    let best: ScanRecord | undefined;
    for (const r of this.rows.values()) {
      if (r.cacheKey !== cacheKey || r.engineVersion !== engineVersion || r.createdAt < since) continue;
      if (r.status === "failed" && !reuseFailed) continue;
      if (!best || r.createdAt >= best.createdAt) best = r;
    }
    return best && structuredClone(best);
  }

  async failStuck(cutoff: Date, error: string) {
    const ids: string[] = [];
    for (const r of this.rows.values()) {
      if ((r.status !== "queued" && r.status !== "running") || r.updatedAt >= cutoff) continue;
      Object.assign(r, { status: "failed", error, updatedAt: new Date() });
      ids.push(r.id);
    }
    return ids;
  }

  async deleteOlderThan(cutoff: Date) {
    let n = 0;
    for (const [id, r] of this.rows) if (r.createdAt < cutoff && this.rows.delete(id)) n++;
    return n;
  }

  async ping() {}
  async close() {}
}

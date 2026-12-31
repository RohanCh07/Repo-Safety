import { Pool } from "pg";
import type { ScanRecord } from "../../scans/model.js";
import type { ReuseQuery, ScanStore } from "./index.js";
import { migrate } from "./migrations.js";

interface Row {
  id: string;
  status: ScanRecord["status"];
  target: string;
  cache_key: string | null;
  engine_version: string;
  report: ScanRecord["report"] | null;
  error: string | null;
  created_at: Date;
  updated_at: Date;
}

const fromRow = (r: Row): ScanRecord => ({
  id: r.id,
  status: r.status,
  target: r.target,
  engineVersion: r.engine_version,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  ...(r.cache_key ? { cacheKey: r.cache_key } : {}),
  ...(r.report ? { report: r.report } : {}),
  ...(r.error ? { error: r.error } : {}),
});

/**
 * Postgres refuses NUL characters and half surrogate pairs in JSON, and file
 * names or code from a hostile repo can contain both. JSON.stringify writes
 * exactly those as \\uXXXX escapes, so they can be swapped for "\uFFFD".
 */
export function toJson(report: unknown): string {
  return JSON.stringify(report).replace(/(?<!\\)((?:\\\\)*)\\u(?:0000|d[89a-f][0-9a-f]{2})/g, "$1\uFFFD");
}

export class PgScanStore implements ScanStore {
  private constructor(private readonly pool: Pool) {}

  static async connect(connectionString: string): Promise<PgScanStore> {
    const pool = new Pool({ connectionString, max: 10, connectionTimeoutMillis: 5000, idleTimeoutMillis: 30_000 });
    pool.on("error", () => undefined); // idle connections drop when the database restarts
    await migrate(pool);
    return new PgScanStore(pool);
  }

  async create(r: ScanRecord) {
    await this.pool.query(
      "INSERT INTO scans (id, status, target, cache_key, engine_version, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7)",
      [r.id, r.status, r.target, r.cacheKey ?? null, r.engineVersion, r.createdAt, r.updatedAt],
    );
  }

  async get(id: string) {
    const { rows } = await this.pool.query<Row>("SELECT * FROM scans WHERE id = $1", [id]);
    return rows[0] && fromRow(rows[0]);
  }

  async update(id: string, { status, report, error }: Partial<ScanRecord>) {
    await this.pool.query(
      "UPDATE scans SET status = COALESCE($2, status), report = COALESCE($3::jsonb, report), error = COALESCE($4, error), updated_at = now() WHERE id = $1",
      [id, status ?? null, report ? toJson(report) : null, error ?? null],
    );
  }

  async findReusable({ cacheKey, engineVersion, since, reuseFailed }: ReuseQuery) {
    const { rows } = await this.pool.query<Row>(
      `SELECT * FROM scans
       WHERE cache_key = $1 AND engine_version = $2 AND created_at >= $3 AND (status <> 'failed' OR $4)
       ORDER BY created_at DESC LIMIT 1`,
      [cacheKey, engineVersion, since, reuseFailed],
    );
    return rows[0] && fromRow(rows[0]);
  }

  async failStuck(cutoff: Date, error: string) {
    const res = await this.pool.query<{ id: string }>("UPDATE scans SET status = 'failed', error = $2, updated_at = now() WHERE status IN ('queued', 'running') AND updated_at < $1 RETURNING id", [cutoff, error]);
    return res.rows.map((r) => r.id);
  }

  async deleteOlderThan(cutoff: Date) {
    const res = await this.pool.query("DELETE FROM scans WHERE created_at < $1", [cutoff]);
    return res.rowCount ?? 0;
  }

  async ping() {
    await this.pool.query("SELECT 1");
  }

  async close() {
    await this.pool.end();
  }
}

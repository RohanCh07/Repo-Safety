import type pg from "pg";

/** Applied in order, once each. Never edit an entry that has shipped; add a new one. */
const MIGRATIONS: string[] = [
  `CREATE TABLE IF NOT EXISTS scans (
     id             TEXT PRIMARY KEY,
     status         TEXT NOT NULL,
     target         TEXT NOT NULL,
     cache_key      TEXT,
     engine_version TEXT NOT NULL,
     report         JSONB,
     error          TEXT,
     created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
     updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
   );
   CREATE INDEX IF NOT EXISTS scans_created_idx ON scans (created_at);`,
  // Reuse looks at running scans too, and no longer searches by target.
  `DROP INDEX IF EXISTS scans_cache_idx;
   DROP INDEX IF EXISTS scans_target_idx;
   CREATE INDEX scans_reuse_idx ON scans (cache_key, engine_version, created_at DESC) WHERE cache_key IS NOT NULL;
   CREATE INDEX scans_unfinished_idx ON scans (updated_at) WHERE status IN ('queued', 'running');`,
];

const LOCK_ID = 7_305_511;

/** Safe to call from the API and every worker at the same moment. */
export async function migrate(pool: pg.Pool): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1)", [LOCK_ID]);
    await client.query("CREATE TABLE IF NOT EXISTS schema_migrations (version INT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())");
    const { rows } = await client.query<{ version: number }>("SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations");
    for (let v = rows[0]!.version; v < MIGRATIONS.length; v++) {
      await client.query(MIGRATIONS[v]!);
      await client.query("INSERT INTO schema_migrations (version) VALUES ($1)", [v + 1]);
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

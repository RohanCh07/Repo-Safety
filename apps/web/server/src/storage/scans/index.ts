import type { ScanRecord } from "../../scans/model.js";

export interface ReuseQuery {
  cacheKey: string;
  engineVersion: string;
  since: Date;
  /** Also return failed scans, so a badge doesn't restart a broken scan on every visit. */
  reuseFailed: boolean;
}

export interface ScanStore {
  create(rec: ScanRecord): Promise<void>;
  get(id: string): Promise<ScanRecord | undefined>;
  update(id: string, patch: Partial<Pick<ScanRecord, "status" | "report" | "error">>): Promise<void>;
  /** The newest finished or running scan with this key, if any. */
  findReusable(q: ReuseQuery): Promise<ScanRecord | undefined>;
  /** Mark scans that haven't moved since `cutoff` as failed. */
  failStuck(cutoff: Date, error: string): Promise<string[]>;
  deleteOlderThan(cutoff: Date): Promise<number>;
  /** Throws when the store can't be reached. */
  ping(): Promise<void>;
  close(): Promise<void>;
}

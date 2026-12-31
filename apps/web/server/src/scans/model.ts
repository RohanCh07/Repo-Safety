import type { ScanReport } from "@repo-safety/core";
import type { RepoRef } from "@repo-safety/remote";

export type ScanStatus = "queued" | "running" | "done" | "failed";

export interface ScanRecord {
  id: string;
  status: ScanStatus;
  /** What the user asked to scan, shown on the report page. */
  target: string;
  /** Identifies equal scans, e.g. "github:owner/repo@<sha>", so they are shared. */
  cacheKey?: string;
  engineVersion: string;
  report?: ScanReport;
  error?: string;
  createdAt: Date;
  updatedAt: Date;
}

export type ScanJob =
  | { id: string; kind: "repo"; repo: RepoRef; commit?: string }
  | { id: string; kind: "upload"; uploadKey: string; fileName: string };

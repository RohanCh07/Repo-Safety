import type { ScanReport } from "@repo-safety/core";
import type { RepoRef } from "@repo-safety/remote";

export type ScanInput =
  | { kind: "repo"; repo: RepoRef; commit?: string }
  | { kind: "zip"; data: Buffer; label: string };

export interface ScanSettings {
  githubToken?: string;
  maxDownloadBytes: number;
  reputation: boolean;
}

/** Turns untrusted input into a report. Implementations must never execute it. */
export interface Scanner {
  scan(input: ScanInput): Promise<ScanReport>;
}

/** The scan was stopped because it used too much time or memory. */
export class ScanLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ScanLimitError";
  }
}

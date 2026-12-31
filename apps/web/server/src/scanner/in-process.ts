import type { FetchLike } from "@repo-safety/remote";
import type { ScanInput, Scanner, ScanSettings } from "./index.js";
import { runScan } from "./run-scan.js";

/** Runs scans on the current thread. For tests, which pass in a fake `fetch`. */
export class InProcessScanner implements Scanner {
  constructor(
    private readonly settings: ScanSettings,
    private readonly fetch?: FetchLike,
  ) {}

  scan(input: ScanInput) {
    return runScan(input, this.settings, { fetch: this.fetch });
  }
}

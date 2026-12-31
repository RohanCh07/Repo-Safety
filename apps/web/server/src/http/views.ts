import { safeOpenSteps } from "@repo-safety/core";
import type { ScanRecord } from "../scans/model.js";

/** What the API returns for a scan. Never includes internal fields. */
export function scanView(r: ScanRecord) {
  return {
    id: r.id,
    status: r.status,
    target: r.target,
    createdAt: r.createdAt,
    ...(r.report ? { report: r.report, safeOpen: safeOpenSteps(r.report) } : {}),
    ...(r.error ? { error: r.error } : {}),
  };
}

/** Compact version for the browser extension badge. */
export function badgeView(r: ScanRecord) {
  return {
    id: r.id,
    status: r.status,
    target: r.target,
    reportPath: `/r/${r.id}`,
    ...(r.report
      ? {
          verdict: r.report.verdict,
          score: r.report.score,
          counts: r.report.counts,
          summary: r.report.summary,
          ...(r.report.origin?.commit ? { commit: r.report.origin.commit } : {}),
          scannedAt: r.updatedAt,
        }
      : {}),
    ...(r.error ? { error: r.error } : {}),
  };
}

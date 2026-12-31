import { createContext } from "./context.js";
import { readFolder } from "./ingest/folder.js";
import { resolveLimits, type IngestLimits } from "./ingest/limits.js";
import { readZipBuffer, readZipFile } from "./ingest/zip.js";
import { buildReport } from "./report/index.js";
import { builtinRules } from "./rules/index.js";
import type { Finding, RepoOrigin, Rule, ScanReport, ScannedFile, SourceKind } from "./types.js";

export interface ScanOptions {
  limits?: Partial<IngestLimits>;
  rules?: Rule[];
  /** Shown in the report instead of the path. */
  label?: string;
  /** For repo scans: which repository and commit this is. */
  origin?: RepoOrigin;
  /** For repo scans: paths `git clone` would bring that the archive left out. */
  missingFiles?: string[];
  /** For repo scans: files fetched separately because the archive left them out. */
  extraFiles?: ScannedFile[];
  /** Findings from checks outside this engine, such as registry lookups. */
  extraFindings?: Finding[];
}

/** Scan files that are already in memory. Nothing is executed. */
export function scanFiles(files: ScannedFile[], source: SourceKind, target: string, opts: ScanOptions = {}, startedAt = Date.now()): ScanReport {
  if (opts.extraFiles?.length) files = [...files, ...opts.extraFiles];
  const ctx = createContext(files, source, opts.missingFiles);
  const findings: Finding[] = [...(opts.extraFindings ?? [])];
  for (const rule of opts.rules ?? builtinRules) {
    try {
      for (const f of rule.check(ctx)) findings.push(f);
    } catch (err) {
      // A broken rule must never hide other findings, or pass as "clear".
      findings.push({
        ruleId: rule.id,
        severity: "suspicious",
        title: "A check could not finish",
        explanation: `The "${rule.title}" check failed on this repo (${(err as Error).message}). Other checks still ran, but this one gives no answer.`,
        file: "",
      });
    }
  }

  const stats = { filesSeen: files.length, filesRead: 0, bytesRead: 0, skippedLarge: 0, skippedBinary: 0, symlinks: 0, durationMs: 0 };
  for (const f of files) {
    if (f.content !== undefined) {
      stats.filesRead++;
      stats.bytesRead += f.size;
    }
    if (f.skipped === "too-large") stats.skippedLarge++;
    if (f.skipped === "binary") stats.skippedBinary++;
    if (f.isSymlink) stats.symlinks++;
  }
  stats.durationMs = Date.now() - startedAt;
  return buildReport({ target: opts.label ?? target, source, findings, stats, origin: opts.origin });
}

export async function scanFolder(dir: string, opts: ScanOptions = {}): Promise<ScanReport> {
  const start = Date.now();
  const files = await readFolder(dir, resolveLimits(opts.limits));
  return scanFiles(files, "folder", dir, opts, start);
}

export async function scanZip(file: string, opts: ScanOptions = {}): Promise<ScanReport> {
  const start = Date.now();
  const files = await readZipFile(file, resolveLimits(opts.limits));
  return scanFiles(files, "zip", file, opts, start);
}

export async function scanZipBuffer(buf: Buffer, opts: ScanOptions & { label: string; source?: "zip" | "repo" }): Promise<ScanReport> {
  const start = Date.now();
  const files = await readZipBuffer(buf, resolveLimits(opts.limits));
  return scanFiles(files, opts.source ?? "zip", opts.label, opts, start);
}

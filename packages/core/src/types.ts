/** How serious a single finding is. */
export type Severity = "info" | "suspicious" | "dangerous";

/**
 * The overall answer for a scanned repository. "clear" means "no known traps
 * found". There is deliberately no "safe": a scan can't promise that.
 */
export type Verdict = "clear" | "suspicious" | "dangerous";

/**
 * Where the files came from.
 * - `folder`: a folder on this computer
 * - `zip`: an archive someone sent, which can carry a hostile `.git` folder
 * - `repo`: downloaded from a Git host, which leaves some files out
 */
export type SourceKind = "folder" | "zip" | "repo";

/** The everyday action that makes a trap go off. */
export type Trigger = "open" | "agent" | "install" | "git" | "build" | "run";

/** One file from the scanned repository, read without executing anything. */
export interface ScannedFile {
  /** Normalized, forward-slash path relative to the repository root. */
  path: string;
  /** Size in bytes, as read (not as claimed by an archive header). */
  size: number;
  /** UTF-8 text content. Undefined for binary or skipped files. */
  content?: string;
  /** True when the file looks like binary data. */
  isBinary: boolean;
  /** True when the entry is a symbolic link. Links are never followed. */
  isSymlink: boolean;
  /** For symlinks, the link target as stored in the repo. */
  linkTarget?: string;
  /** Text file with NUL bytes in it, a trick to make scanners skip it. */
  hasNulBytes?: boolean;
  /** Why content was not loaded, if it wasn't. */
  skipped?: "too-large" | "binary" | "symlink" | "dependency" | "unreadable";
}

/** Something a rule noticed. */
export interface Finding {
  ruleId: string;
  severity: Severity;
  /** What the user has to do for this to go off. Missing when it doesn't apply. */
  trigger?: Trigger;
  /** Short headline, e.g. "Task runs automatically when the folder opens". */
  title: string;
  /** Plain-English explanation aimed at a junior developer. */
  explanation: string;
  /** What the user should do about it. */
  recommendation?: string;
  file: string;
  /** 1-based line number, when known. */
  line?: number;
  /** The relevant line(s) of the file, trimmed. */
  snippet?: string;
  /** Link to the exact line on the Git host, for repo scans. */
  url?: string;
}

/** Context passed to every rule. */
export interface RuleContext {
  files: ScannedFile[];
  /** Case-insensitive lookup by path, the way macOS and Windows see files. */
  find(path: string): ScannedFile | undefined;
  /** True for test fixtures of a real project (not a project named "test"). */
  isFixture(path: string): boolean;
  source: SourceKind;
  /** Paths a `git clone` would bring that the downloaded archive left out. */
  missingFiles: string[];
}

export interface Rule {
  id: string;
  title: string;
  description: string;
  check(ctx: RuleContext): Finding[];
}

export interface ScanStats {
  filesSeen: number;
  filesRead: number;
  bytesRead: number;
  skippedLarge: number;
  skippedBinary: number;
  symlinks: number;
  durationMs: number;
}

/** The exact repository and commit a report is about. */
export interface RepoOrigin {
  host: "github" | "gitlab" | "bitbucket";
  owner: string;
  repo: string;
  commit?: string;
}

/** One row of the "what happens if you..." summary. */
export interface TimelineEntry {
  trigger: Trigger;
  /** e.g. "Open the folder in an editor" */
  action: string;
  severity: Severity;
  count: number;
}

export interface ScanReport {
  tool: { name: "repo-safety"; version: string };
  target: string;
  source: SourceKind;
  origin?: RepoOrigin;
  verdict: Verdict;
  score: number;
  summary: string;
  /** What each everyday action would set off, in the order people do them. */
  timeline: TimelineEntry[];
  findings: Finding[];
  counts: Record<Severity, number>;
  stats: ScanStats;
  disclaimer: string;
}

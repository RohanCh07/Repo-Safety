import type { CommandReport, SafeStep, ScanReport, Verdict } from "@repo-safety/core";
import type { Step } from "@repo-safety/ui";

// What the extension and its two webviews say to each other. A webview shows
// text from hostile projects, so the extension checks every message it gets.

export const RUNNABLE = ["scanWorkspace", "scanFolder", "scanZip", "showReport"] as const;

export type ToHost =
  | { type: "ready" }
  | { type: "run"; command: (typeof RUNNABLE)[number] }
  | { type: "link"; text: string }
  | { type: "command"; text: string }
  /** Open the place of a finding, by its position in the report that is showing. */
  | { type: "open"; report: number; finding: number }
  | { type: "step"; report: number; step: number }
  | { type: "copy"; report: number; step: number };

/** The sidebar's part about the open folder. */
export interface FolderState {
  name?: string;
  status: "none" | "waiting" | "scanning" | "error" | Verdict;
  summary?: string;
  steps?: Step[];
  restricted: boolean;
}

export interface ShownReport {
  report: ScanReport;
  safeOpen: SafeStep[];
  steps: Step[];
  /** Findings can be opened, in the editor or on the Git host. */
  canOpen: boolean;
}

export type ReportView = { kind: "scanning"; target: string } | { kind: "error"; target: string; message: string } | { kind: "command"; report: CommandReport } | { kind: "scan"; reports: ShownReport[] };

export type ToHome = { type: "folder"; state: FolderState } | { type: "command"; report: CommandReport } | { type: "message"; field: "link" | "command"; text: string };
export type ToReport = { type: "view"; view: ReportView };

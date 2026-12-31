import { safeOpenSteps, type ScanReport } from "@repo-safety/core";
import { stepsOf } from "@repo-safety/ui/steps";
import * as vscode from "vscode";
import type { ReportView, ToHost, ToReport } from "./protocol.js";
import { setPage } from "./webview-html.js";

/** The full report, in an editor tab. */
export class ReportPanel implements vscode.Disposable {
  private panel?: vscode.WebviewPanel;
  private view?: ReportView;
  /** Folder of each report that is open here, so its files can be shown. */
  private roots: (vscode.Uri | undefined)[] = [];

  constructor(private readonly extension: vscode.Uri) {}

  get hasReport(): boolean {
    return this.view !== undefined;
  }

  setReports(scanned: { report: ScanReport; root?: vscode.Uri }[]) {
    this.roots = scanned.map((s) => s.root);
    this.set({
      kind: "scan",
      reports: scanned.map(({ report, root }) => ({ report, safeOpen: safeOpenSteps(report), steps: stepsOf(report), canOpen: Boolean(root) })),
    });
  }

  set(view: ReportView) {
    this.view = view;
    void this.panel?.webview.postMessage({ type: "view", view } satisfies ToReport);
  }

  show() {
    if (this.panel) return this.panel.reveal(undefined, true);
    const panel = vscode.window.createWebviewPanel("repoSafety.report", "Repo-Safety report", vscode.ViewColumn.Active);
    this.panel = panel;
    panel.iconPath = vscode.Uri.joinPath(this.extension, "icon.png");
    panel.onDidDispose(() => (this.panel = undefined));
    panel.webview.onDidReceiveMessage((m: ToHost) => this.receive(m));
    setPage(panel.webview, this.extension, "report");
  }

  private receive(m: ToHost) {
    if (m.type === "ready") {
      if (this.view) this.set(this.view);
      return;
    }
    if (this.view?.kind !== "scan" || !("report" in m)) return;
    const shown = this.view.reports[m.report];
    if (m.type === "open") {
      const finding = shown?.report.findings[m.finding];
      if (finding) void this.openFinding(finding, this.roots[m.report]);
    } else {
      const step = shown?.safeOpen[m.step];
      if (m.type === "copy" && step?.command) void vscode.env.clipboard.writeText(step.command);
      if (m.type === "step" && step?.url) openWebsite(step.url);
    }
  }

  private async openFinding(finding: { file: string; line?: number; url?: string }, root: vscode.Uri | undefined) {
    if (!root) return finding.url ? openWebsite(finding.url) : undefined;
    const line = Math.max(0, (finding.line ?? 1) - 1);
    // Always as text: some files, such as notebooks, would otherwise open in an editor that does more than show them.
    try {
      const doc = await vscode.workspace.openTextDocument(vscode.Uri.joinPath(root, ...finding.file.split("/")));
      await vscode.window.showTextDocument(doc, { selection: new vscode.Range(line, 0, line, 0), viewColumn: vscode.ViewColumn.Beside });
    } catch {
      void vscode.window.showWarningMessage(`Repo-Safety: ${finding.file} can't be shown as text.`);
    }
  }

  dispose() {
    this.panel?.dispose();
  }
}

function openWebsite(url: string) {
  if (url.startsWith("https://")) void vscode.env.openExternal(vscode.Uri.parse(url));
}

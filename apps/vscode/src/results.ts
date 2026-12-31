import * as vscode from "vscode";
import { formatText, type ScanReport, type Verdict } from "@repo-safety/core";
import { statusText, toDiagnosticSpecs, type Notice } from "./present.js";

const LEVELS = {
  error: vscode.DiagnosticSeverity.Error,
  warning: vscode.DiagnosticSeverity.Warning,
  information: vscode.DiagnosticSeverity.Information,
};

/** Where scan results appear: Problems panel, status bar and output channel. */
export class Results implements vscode.Disposable {
  private readonly diagnostics = vscode.languages.createDiagnosticCollection("repo-safety");
  private readonly output = vscode.window.createOutputChannel("Repo-Safety");
  private readonly status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  hasReport = false;

  constructor() {
    this.status.command = "repoSafety.showReport";
  }

  setStatus(v: Verdict | "scanning" | "error") {
    const s = statusText(v);
    this.status.text = s.text;
    this.status.tooltip = s.tooltip;
    this.status.backgroundColor =
      v === "dangerous" ? new vscode.ThemeColor("statusBarItem.errorBackground") : v === "suspicious" ? new vscode.ThemeColor("statusBarItem.warningBackground") : undefined;
    this.status.show();
  }

  clearProblems() {
    this.diagnostics.clear();
  }

  addProblems(root: vscode.Uri, report: ScanReport) {
    const byFile = new Map<string, vscode.Diagnostic[]>();
    for (const spec of toDiagnosticSpecs(report)) {
      const d = new vscode.Diagnostic(new vscode.Range(spec.line, 0, spec.line, Number.MAX_SAFE_INTEGER), spec.message, LEVELS[spec.level]);
      d.source = "Repo-Safety";
      d.code = spec.code;
      byFile.set(spec.file, [...(byFile.get(spec.file) ?? []), d]);
    }
    for (const [file, list] of byFile) this.diagnostics.set(vscode.Uri.joinPath(root, ...file.split("/")), list);
  }

  write(reports: ScanReport[]) {
    this.writeText(reports.map((r) => formatText(r)).join("\n\n"));
  }

  writeText(text: string) {
    this.output.clear();
    this.output.appendLine(text);
    this.hasReport = true;
  }

  show() {
    this.output.show(true);
  }

  /** Show a message and handle its buttons. */
  async notify(n: Notice, opts: { modal?: boolean; problems?: boolean } = {}) {
    const show = { error: vscode.window.showErrorMessage, warning: vscode.window.showWarningMessage, info: vscode.window.showInformationMessage }[n.kind];
    const actions = n.kind === "info" ? [] : [...(opts.problems ? ["Show findings"] : []), "Full report"];
    const choice = await show(n.message, { modal: opts.modal ?? false }, ...actions);
    if (choice === "Show findings") void vscode.commands.executeCommand("workbench.actions.view.problems");
    if (choice === "Full report") this.show();
  }

  dispose() {
    this.diagnostics.dispose();
    this.output.dispose();
    this.status.dispose();
  }
}

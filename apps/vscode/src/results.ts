import * as vscode from "vscode";
import type { ScanReport, Verdict } from "@repo-safety/core";
import { statusText, toDiagnosticSpecs, type Notice } from "./present.js";

const LEVELS = {
  error: vscode.DiagnosticSeverity.Error,
  warning: vscode.DiagnosticSeverity.Warning,
  information: vscode.DiagnosticSeverity.Information,
};

/** Where scan results appear in VS Code itself: Problems panel, status bar and messages. */
export class Results implements vscode.Disposable {
  private readonly diagnostics = vscode.languages.createDiagnosticCollection("repo-safety");
  private readonly status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);

  constructor(private readonly showReport: (folder: boolean) => void) {
    this.status.command = { command: "repoSafety.showReport", title: "Show report", arguments: ["folder"] };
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

  /** Show a message and handle its buttons. */
  async notify(n: Notice, opts: { modal?: boolean; problems?: boolean } = {}) {
    const show = { error: vscode.window.showErrorMessage, warning: vscode.window.showWarningMessage, info: vscode.window.showInformationMessage }[n.kind];
    const actions = n.kind === "info" ? [] : [...(opts.problems ? ["Show findings"] : []), "Full report"];
    const choice = await show(n.message, { modal: opts.modal ?? false }, ...actions);
    if (choice === "Show findings") void vscode.commands.executeCommand("workbench.actions.view.problems");
    if (choice === "Full report") this.showReport(opts.problems ?? false);
  }

  dispose() {
    this.diagnostics.dispose();
    this.status.dispose();
  }
}

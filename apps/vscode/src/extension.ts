import * as vscode from "vscode";
import { checkCommand, formatCommandText, IngestError, MAX_COMMAND_LENGTH, type ScanReport } from "@repo-safety/core";
import { looksLikeRepoUrl, parseRepoUrl, scanTarget } from "@repo-safety/remote";
import { commandNotice, notice, shouldScanOnOpen, type ScanMode } from "./present.js";
import { Results } from "./results.js";

const SCANNED = "repoSafety.scanned";
const settings = () => vscode.workspace.getConfiguration("repoSafety");

export function activate(context: vscode.ExtensionContext) {
  const results = new Results();
  let latest = 0;

  /** Scan every open folder. Files are only read: nothing from them is executed. */
  async function scanWorkspace(userRequested: boolean) {
    const folders = vscode.workspace.workspaceFolders?.filter((f) => f.uri.scheme === "file") ?? [];
    if (folders.length === 0) {
      if (userRequested) void vscode.window.showInformationMessage('Repo-Safety: open a folder first, or use "Scan a Folder Without Opening It".');
      return;
    }
    const run = ++latest;
    results.setStatus("scanning");
    try {
      const scanned = [];
      for (const folder of folders) {
        scanned.push({ folder, report: await scanTarget(folder.uri.fsPath, { label: folder.name, online: settings().get("checkPackagesOnline", false) }) });
      }
      if (run !== latest) return; // a newer scan has started
      results.clearProblems();
      for (const { folder, report } of scanned) results.addProblems(folder.uri, report);
      const reports = scanned.map((s) => s.report);
      const worst = worstOf(reports);
      results.setStatus(worst.verdict);
      results.write(reports);
      void context.workspaceState.update(SCANNED, true);

      const trusted = vscode.workspace.isTrusted;
      if (worst.verdict !== "clear" || userRequested) {
        await results.notify(notice(worst, trusted ? "trusted" : "restricted"), { modal: worst.verdict === "dangerous", problems: true });
      }
    } catch (err) {
      if (run !== latest) return;
      results.setStatus("error");
      results.writeText(`The scan could not finish: ${describe(err)}`);
      if (userRequested) void vscode.window.showErrorMessage(`Repo-Safety: ${describe(err)}`);
    }
  }

  /** Scan something that is NOT open here, so nothing in it can run before you decide. */
  async function scanOutside(target: string, online: boolean) {
    try {
      const report = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Repo-Safety: checking ${target}` }, () => scanTarget(target, { online }));
      results.write([report]);
      results.show();
      await results.notify(notice(report, "outside"));
    } catch (err) {
      void vscode.window.showErrorMessage(`Repo-Safety: ${describe(err)}`);
    }
  }

  const commands: Record<string, () => unknown> = {
    scanWorkspace: () => scanWorkspace(true),
    showReport: () => (results.hasReport ? results.show() : scanWorkspace(true)),
    async scanLink() {
      const clipboard = (await vscode.env.clipboard.readText()).trim();
      const link = await vscode.window.showInputBox({
        title: "Check a repo before you clone it",
        prompt: "GitHub, GitLab or Bitbucket link, or a git clone command",
        value: clipboard.length < 500 && looksLikeRepoUrl(clipboard) ? clipboard : "",
        ignoreFocusOut: true,
        validateInput: (text) => {
          if (!text.trim()) return undefined;
          try {
            parseRepoUrl(text);
            return undefined;
          } catch (err) {
            return (err as Error).message;
          }
        },
      });
      if (link?.trim()) await scanOutside(link.trim(), true);
    },
    async scanFolder() {
      const picked = await vscode.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false, openLabel: "Scan folder" });
      if (picked?.[0]) await scanOutside(picked[0].fsPath, settings().get("checkPackagesOnline", false));
    },
    async scanZip() {
      const picked = await vscode.window.showOpenDialog({ canSelectFiles: true, filters: { "ZIP archives": ["zip"] }, openLabel: "Scan ZIP" });
      if (picked?.[0]) await scanOutside(picked[0].fsPath, settings().get("checkPackagesOnline", false));
    },
    async checkCommand() {
      const command = await vscode.window.showInputBox({
        title: "Check a command before you run it",
        prompt: "Paste the command here, not in the terminal. It is only read, never run.",
        ignoreFocusOut: true,
        validateInput: (text) => (text.length > MAX_COMMAND_LENGTH ? "That is too long to check. Treat it as unsafe." : undefined),
      });
      if (!command?.trim()) return;
      const report = checkCommand(command);
      results.writeText(formatCommandText(report));
      await results.notify(commandNotice(report));
    },
  };

  context.subscriptions.push(
    results,
    ...Object.entries(commands).map(([name, run]) => vscode.commands.registerCommand(`repoSafety.${name}`, run)),
    vscode.workspace.onDidChangeWorkspaceFolders(() => {
      if (settings().get<ScanMode>("scanOnOpen", "new") !== "never") void scanWorkspace(false);
    }),
  );

  if (shouldScanOnOpen(settings().get<ScanMode>("scanOnOpen", "new"), vscode.workspace.isTrusted, context.workspaceState.get(SCANNED, false))) {
    void scanWorkspace(false);
  }
}

export function deactivate() {}

function worstOf(reports: ScanReport[]): ScanReport {
  return reports.find((r) => r.verdict === "dangerous") ?? reports.find((r) => r.verdict === "suspicious") ?? reports[0]!;
}

function describe(err: unknown): string {
  return err instanceof IngestError ? `Rejected: ${err.message} Treat this project as unsafe.` : (err as Error).message;
}

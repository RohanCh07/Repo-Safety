import * as vscode from "vscode";
import { checkCommand, IngestError, MAX_COMMAND_LENGTH, type ScanReport } from "@repo-safety/core";
import { looksLikeRepoUrl, parseRepoUrl, scanTarget } from "@repo-safety/remote";
import { stepsOf } from "@repo-safety/ui/steps";
import { HomeView } from "./home-view.js";
import { commandNotice, notice, shouldScanOnOpen, type ScanMode } from "./present.js";
import { RUNNABLE, type FolderState, type ToHost } from "./protocol.js";
import { ReportPanel } from "./report-panel.js";
import { Results } from "./results.js";

const SCANNED = "repoSafety.scanned";
const TOO_LONG = "That is too long to check. Treat it as unsafe.";
const settings = () => vscode.workspace.getConfiguration("repoSafety");

export function activate(context: vscode.ExtensionContext) {
  const report = new ReportPanel(context.extensionUri);
  const results = new Results((folder) => (folder ? showFolderReport() : report.show()));
  const home = new HomeView(context.extensionUri, (m) => void receive(m));
  let latest = 0;
  let outside = 0;

  /** The tab shows one report at a time: the open folder's, or the last thing checked from outside. */
  let folderReport: (() => void) | undefined;
  let showing: "folder" | "outside" = "folder";
  /** Keep the folder's report, and show it unless the person is reading another one. */
  function setFolderReport(set: () => void) {
    folderReport = set;
    if (showing === "folder") set();
  }
  function showFolderReport() {
    if (!folderReport) return scanWorkspace(true);
    showing = "folder";
    folderReport();
    report.show();
  }

  const localFolders = () => vscode.workspace.workspaceFolders?.filter((f) => f.uri.scheme === "file") ?? [];
  /** The state of the open folder, in the status bar and the sidebar. */
  function setFolder(status: Exclude<FolderState["status"], "none" | "waiting">, more: { summary?: string; scanned?: ScanReport } = {}) {
    results.setStatus(status);
    const { summary, scanned } = more;
    const name = scanned?.target ?? localFolders().map((f) => f.name).join(", ");
    home.setFolder({ status, name, restricted: !vscode.workspace.isTrusted, ...(summary ? { summary } : {}), ...(scanned ? { steps: stepsOf(scanned) } : {}) });
  }

  /** Scan every open folder. Files are only read: nothing from them is executed. */
  async function scanWorkspace(userRequested: boolean) {
    const folders = localFolders();
    if (folders.length === 0) {
      if (userRequested) void vscode.window.showInformationMessage('Repo-Safety: open a folder first, or use "Scan a Folder Without Opening It".');
      return;
    }
    const run = ++latest;
    setFolder("scanning");
    try {
      const scanned: { folder: vscode.WorkspaceFolder; report: ScanReport }[] = [];
      for (const folder of folders) {
        scanned.push({ folder, report: await scanTarget(folder.uri.fsPath, { label: folder.name, online: settings().get("checkPackagesOnline", false) }) });
      }
      if (run !== latest) return; // a newer scan has started
      results.clearProblems();
      for (const s of scanned) results.addProblems(s.folder.uri, s.report);
      const worst = worstOf(scanned.map((s) => s.report));
      setFolder(worst.verdict, { summary: worst.summary, scanned: worst });
      setFolderReport(() => report.setReports(scanned.map((s) => ({ report: s.report, root: s.folder.uri }))));
      void context.workspaceState.update(SCANNED, true);

      const trusted = vscode.workspace.isTrusted;
      if (worst.verdict !== "clear" || userRequested) {
        await results.notify(notice(worst, trusted ? "trusted" : "restricted"), { modal: worst.verdict === "dangerous", problems: true });
      }
    } catch (err) {
      if (run !== latest) return;
      setFolder("error", { summary: describe(err) });
      setFolderReport(() => report.set({ kind: "error", target: folders.map((f) => f.name).join(", "), message: describe(err) }));
      if (userRequested) void vscode.window.showErrorMessage(`Repo-Safety: ${describe(err)}`);
    }
  }

  /** Scan something that is NOT open here, so nothing in it can run before you decide. */
  async function scanOutside(target: string, online: boolean) {
    const run = ++outside;
    showing = "outside";
    report.set({ kind: "scanning", target });
    report.show();
    try {
      const scanned = await scanTarget(target, { online });
      if (run === outside && showing === "outside") report.setReports([{ report: scanned }]);
    } catch (err) {
      if (run === outside && showing === "outside") report.set({ kind: "error", target, message: describe(err) });
    }
  }

  async function receive(m: ToHost) {
    if (m.type === "run" && m.command === "showReport") return void showFolderReport();
    if (m.type === "run" && RUNNABLE.includes(m.command)) await commands[m.command]?.();
    if (m.type === "link") {
      const problem = linkProblem(m.text);
      home.post({ type: "message", field: "link", text: problem ?? "" });
      if (!problem) await scanOutside(m.text, true);
    }
    if (m.type === "command") {
      if (m.text.length > MAX_COMMAND_LENGTH) home.post({ type: "message", field: "command", text: TOO_LONG });
      else home.post({ type: "command", report: checkCommand(m.text) });
    }
  }

  const commands: Record<string, (which?: unknown) => unknown> = {
    scanWorkspace: () => scanWorkspace(true),
    showReport: (which?: unknown) => (which === "folder" ? showFolderReport() : report.hasReport ? report.show() : scanWorkspace(true)),
    async scanLink() {
      const clipboard = (await vscode.env.clipboard.readText()).trim();
      const link = await vscode.window.showInputBox({
        title: "Check a repo before you clone it",
        prompt: "GitHub, GitLab or Bitbucket link, or a git clone command",
        value: clipboard.length < 500 && looksLikeRepoUrl(clipboard) ? clipboard : "",
        ignoreFocusOut: true,
        validateInput: (text) => (text.trim() ? linkProblem(text) : undefined),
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
        validateInput: (text) => (text.length > MAX_COMMAND_LENGTH ? TOO_LONG : undefined),
      });
      if (!command?.trim()) return;
      const checked = checkCommand(command);
      showing = "outside";
      outside++;
      report.set({ kind: "command", report: checked });
      await results.notify(commandNotice(checked));
    },
  };

  context.subscriptions.push(
    results,
    report,
    vscode.window.registerWebviewViewProvider("repoSafety.home", home),
    ...Object.entries(commands).map(([name, run]) => vscode.commands.registerCommand(`repoSafety.${name}`, run)),
    vscode.workspace.onDidChangeWorkspaceFolders(() => {
      if (settings().get<ScanMode>("scanOnOpen", "new") !== "never") void scanWorkspace(false);
    }),
  );

  if (shouldScanOnOpen(settings().get<ScanMode>("scanOnOpen", "new"), vscode.workspace.isTrusted, context.workspaceState.get(SCANNED, false))) {
    void scanWorkspace(false);
  } else if (localFolders().length) {
    home.setFolder({ status: "waiting", name: localFolders().map((f) => f.name).join(", "), restricted: !vscode.workspace.isTrusted });
  }
}

export function deactivate() {}

/** Why a link can't be checked, if it can't. */
function linkProblem(text: string): string | undefined {
  try {
    parseRepoUrl(text);
    return undefined;
  } catch (err) {
    return (err as Error).message;
  }
}

function worstOf(reports: ScanReport[]): ScanReport {
  return reports.find((r) => r.verdict === "dangerous") ?? reports.find((r) => r.verdict === "suspicious") ?? reports[0]!;
}

function describe(err: unknown): string {
  return err instanceof IngestError ? `Rejected: ${err.message} Treat this project as unsafe.` : (err as Error).message;
}

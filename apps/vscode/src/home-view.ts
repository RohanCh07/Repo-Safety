import type * as vscode from "vscode";
import type { FolderState, ToHome, ToHost } from "./protocol.js";
import { setPage } from "./webview-html.js";

/** The sidebar: the answer for the open folder, and a place to check something else. */
export class HomeView implements vscode.WebviewViewProvider {
  private view?: vscode.WebviewView;
  private folder: FolderState = { status: "none", restricted: false };

  constructor(
    private readonly extension: vscode.Uri,
    private readonly receive: (message: ToHost) => void,
  ) {}

  resolveWebviewView(view: vscode.WebviewView) {
    this.view = view;
    view.onDidDispose(() => (this.view = undefined));
    view.webview.onDidReceiveMessage((m: ToHost) => (m.type === "ready" ? this.setFolder(this.folder) : this.receive(m)));
    setPage(view.webview, this.extension, "home");
  }

  setFolder(state: FolderState) {
    this.folder = state;
    this.post({ type: "folder", state });
    const traps = state.steps?.reduce((sum, s) => sum + (s.severity === "dangerous" ? s.count : 0), 0) ?? 0;
    if (this.view) this.view.badge = traps ? { value: traps, tooltip: `${traps} trap${traps === 1 ? "" : "s"} in this folder` } : undefined;
  }

  post(message: ToHome) {
    void this.view?.webview.postMessage(message);
  }
}

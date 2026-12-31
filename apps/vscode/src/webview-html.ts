import { randomBytes } from "node:crypto";
import * as vscode from "vscode";

/** The page of a webview. It can only load the extension's own files, and can't reach the network. */
export function setPage(webview: vscode.Webview, extension: vscode.Uri, name: "home" | "report") {
  const dist = vscode.Uri.joinPath(extension, "dist");
  webview.options = { enableScripts: true, localResourceRoots: [dist] };
  const nonce = randomBytes(16).toString("base64");
  const file = (path: string) => webview.asWebviewUri(vscode.Uri.joinPath(dist, path)).toString();
  webview.html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource}; font-src ${webview.cspSource}; script-src 'nonce-${nonce}'">
  <meta name="viewport" content="width=device-width">
  <link rel="stylesheet" href="${file(`${name}.css`)}">
  <title>Repo-Safety</title>
</head>
<body>
  <main class="rs ${name}" id="main"></main>
  <script nonce="${nonce}" src="${file(`${name}.js`)}"></script>
</body>
</html>`;
}

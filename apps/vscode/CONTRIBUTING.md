# Working on the VS Code extension

Open this folder in VS Code and press F5 to start a second window with the extension loaded.

```bash
pnpm install && pnpm build
pnpm --filter repo-safety-vscode test          # loads the built bundle with a stand-in for the VS Code API
pnpm --filter repo-safety-vscode run package   # writes a .vsix for the Marketplace and Open VSX
```

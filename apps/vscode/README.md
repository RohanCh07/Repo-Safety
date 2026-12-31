# Repo-Safety for VS Code

Checks a project from a stranger for traps that run code on your computer, **without running any of it**. Works in VS Code and editors built on it, such as Cursor, Windsurf and VSCodium.

## Before you clone or open it

Use the Repo-Safety icon in the activity bar, or these commands:

| Command | What it does |
|---|---|
| **Repo-Safety: Check a Repo Link Before Cloning…** | Checks a GitHub, GitLab or Bitbucket link |
| **Repo-Safety: Check a Command Before Running It…** | Explains a command someone asked you to paste |
| **Repo-Safety: Scan a Folder Without Opening It…** | Checks a folder that isn't open, so nothing in it can start |
| **Repo-Safety: Scan a ZIP File…** | Checks a ZIP without unpacking it |

This is the safest way to use it.

## When you open a folder

The extension also works in Restricted Mode, which is what stops tasks from starting by themselves. It checks every folder you haven't trusted, and every other folder the first time you open it. The sidebar shows the answer, the report tab explains every finding, and the Problems panel marks the exact line.

> When VS Code asks "Do you trust the authors?", choose **No**, let Repo-Safety finish, then decide.

**Cursor and some other editors have Workspace Trust turned off**, so a trap can start before any extension gets to look. Set `security.workspace.trust.enabled` to `true`, and check links before you clone.

## Settings

- `repoSafety.scanOnOpen`: `new` (default), `always` or `never`.
- `repoSafety.checkPackagesOnline`: ask npm and PyPI about the project's dependencies. Off by default for folders and ZIPs, because it sends package names to those registries. Nothing else leaves your computer.

"No known traps found" lowers the risk. It can't guarantee that a project is safe.

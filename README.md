# Repo-Safety

**See what's inside a repo before you open it.** Some "take-home tests" and freelance projects are traps: they run malware as soon as you open the folder, install the packages or use git. Repo-Safety reads a project without running anything in it and tells you which of those steps would set something off, with the file, the line and a plain-English reason.

It gives one of three answers: **dangerous**, **suspicious** or **no known traps found**. It never says "safe", because no scan can promise that.

## Use it

| When you are | Use | Folder |
|---|---|---|
| Sent a link, a ZIP or a command | The web app: paste it, get a report you can share | [`apps/web`](apps/web) |
| Looking at a repo on GitHub, GitLab or Bitbucket | The browser extension: the verdict next to the repo's name | [`apps/browser`](apps/browser) |
| Opening it in VS Code, Cursor, Windsurf or VSCodium | The editor extension: checks the folder while it's still in Restricted Mode, and links before you clone | [`apps/vscode`](apps/vscode) |
| In a terminal, or letting an AI agent work | The command line tool, which is also an MCP server | [`packages/cli`](packages/cli) |
| Reviewing pull requests | The GitHub Action below | [`action.yml`](action.yml) |

```bash
pnpm install && pnpm build

node packages/cli/dist/cli.js https://github.com/owner/repo      # a link, folder or ZIP
node packages/cli/dist/cli.js command "curl https://... | sh"    # a command you were told to paste
node apps/web/server/dist/api.js                                 # the web app on http://localhost:8080
```

## GitHub Action

Checks the repo on every push. Traps fail the job, and findings show up on the lines they are about.

```yaml
permissions:
  contents: read
  security-events: write
steps:
  - uses: actions/checkout@v4
  - uses: RohanCh07/Repo-Safety@v0.2.0   # exists once the first release is tagged
    with:
      fail-on: dangerous                 # or suspicious, or never
      sarif-file: repo-safety.sarif
  - uses: github/codeql-action/upload-sarif@v3
    if: always()
    with:
      sarif_file: repo-safety.sarif
```

## How it fits together

```
packages/core      the scanning engine: reads files, runs rules, writes reports. Never uses the network.
packages/remote    repo links, downloads and npm/PyPI lookups, all through one guarded client
packages/ui        the look shared by the two extensions
packages/cli       command line tool and MCP server
apps/web           API, scan workers, landing page and report page
apps/vscode        editor extension
apps/browser       browser extension
```

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains the design, [docs/ROADMAP.md](docs/ROADMAP.md) what is done and what is next.

## Working on it

`pnpm build`, `pnpm lint` and `pnpm test` cover every package. The Postgres and Redis tests run when `DATABASE_URL` and `REDIS_URL` are set.

- **Never put real malware in this repo.** Test files only imitate traps, with harmless commands such as `echo hello` and addresses ending in `.invalid`.
- **Never run anything from a scanned project.** Everything is read-only.
- **Treat every input as hostile.** Cap sizes, check paths, and only show report data as text.
- **Found a way around the scanner?** Add it to `packages/core/test/evasion.test.ts` first, then fix the rule.

Scanning this repo reports "dangerous". That is expected, because `packages/core/test/fixtures/malicious-like/` imitates every trap.

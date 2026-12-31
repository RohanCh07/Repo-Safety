# Architecture

```
 browser extension ─┐
 landing page ──────┤► API ──► Redis queue ──► worker ──► scan thread
                    │   │                        │            │
                    │   └────── Postgres ◄───────┘            │
 editor extension ──┤                                         ▼
 command line, MCP ─┴──────────────► packages/remote ──► packages/core
 GitHub Action                       (network)           (rules, offline)
```

## Rules that shape the code

1. **Core never touches the network or runs anything.** It takes files and returns a report, so every surface gives the same answer.
2. **All network access goes through `getCapped`** in `packages/remote/src/http.ts`: https only, a fixed list of hosts checked on every redirect, a byte cap and a deadline. A pasted link can't reach internal services.
3. **If something can't be checked, the report says so.** Files that can run by themselves are always read. An unreadable one, a rule that crashes or a file missing from the download turns into a finding, never into silence.
4. **A report belongs to a commit.** Results are cached by commit and engine version. A push means a new scan.
5. **Report data is hostile.** It quotes a stranger's files, so pages insert it as text only and run under a content security policy without inline code. The MCP server tells agents to treat it as data.

## Web server (`apps/web/server/src`)

| Folder | Job | Knows about |
|---|---|---|
| `http/` | Routes, security headers, rate limits, error messages | `scans/` |
| `scans/` | What a scan is: start, reuse, process, retry, clean up | `scanner/`, `queue/`, `storage/` interfaces |
| `scanner/` | Runs one scan in a throwaway thread with a time and memory limit | `core`, `remote` |
| `queue/` | BullMQ on Redis, or inline for local use | |
| `storage/` | Scans in Postgres, uploads in S3, or both in memory | |
| `container.ts` | Picks the implementations from the config | everything |

`api.ts` and `worker.ts` are the two processes. Run as many of each as you need.

Each repo or ZIP is scanned in its own thread that receives no secrets except the GitHub token it needs for downloads. If a hostile file makes it hang or run out of memory, only that thread ends.

## Following a scan

1. `POST /api/scans` checks the link, asks the host for the current commit and returns an existing report for it if there is one.
2. Otherwise it stores a queued scan and adds a job. Simultaneous requests for the same commit share one scan.
3. A worker downloads the archive, asks npm and PyPI about the direct dependencies, and runs the rules.
4. The report page polls until the scan is done. Reports are deleted after 30 days, uploads right after the scan.

## Adding things

- **A rule:** see [packages/core](../packages/core/README.md).
- **A Git host:** one adapter in `packages/remote/src/hosts`, its domains in `http.ts` and `repo-url.ts`.
- **An output format:** one function in `packages/core/src/report`, and an option in the command line tool.

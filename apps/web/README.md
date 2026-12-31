# Web app

Paste a repo link, upload a ZIP or check a command, and get a report you can share.

- `server/` is the API and the scan workers. [docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md) explains its layers.
- `frontend/` is the landing page and the report page, built to static files that the server sends.

## API

| Method | Path | Description |
|---|---|---|
| `POST` | `/api/scans` | Body `{"url": "https://github.com/owner/repo"}`. Returns `202` with a scan id, or `200` with a cached report for the same commit. |
| `POST` | `/api/scans/upload` | Multipart field `file` with a `.zip` (50 MB max). |
| `GET` | `/api/scans/:id` | Scan status and report. |
| `GET` | `/api/repos/:host/<owner>/<repo>?ref=` | Compact verdict for the current commit, for the browser extension. Starts a scan if that commit has none. |
| `POST` | `/api/commands/check` | Body `{"command": "..."}`. Explains a terminal command. Nothing is stored. |
| `GET` | `/api/health`, `/api/ready` | Is the process up, and are Postgres and Redis reachable. |
| `GET` | `/r/:id`, `/example` | Report page, and one for a made-up project. |

## Safety

- Only `https` links to github.com, gitlab.com and bitbucket.org are accepted, and every download redirect is checked against an allowlist (no SSRF).
- Downloads and uploads are size-capped; archives are scanned in memory and never extracted or executed.
- Uploaded ZIPs are deleted right after scanning; reports are deleted after `REPORT_RETENTION_DAYS` (30).
- Every scan runs in its own thread with a time and memory limit.
- Scan endpoints are rate limited per address (`RATE_LIMIT_PER_MINUTE`, default 20). Behind a proxy, set `TRUST_PROXY`, or all visitors share one limit.
- Pages use a strict Content Security Policy, and report data is only ever inserted as text.

## Run it

**Quick (no Docker, scans run inside the API process, data kept in memory):**

```bash
pnpm install && pnpm build
REPO_SAFETY_INLINE_WORKER=1 node apps/web/server/dist/api.js   # http://localhost:8080
```

**Full stack (Postgres, Redis, S3 storage, 2 workers):** `docker compose up --build` from the repo root.

**Tests:** `pnpm --filter @repo-safety/web-server test`. To also run the Postgres and Redis integration tests, set `DATABASE_URL` and `REDIS_URL`.

| Env var | Default | Purpose |
|---|---|---|
| `PORT` | `8080` | HTTP port |
| `DATABASE_URL` | (memory) | Postgres connection string |
| `REDIS_URL` | (inline worker) | Redis for the BullMQ queue |
| `S3_BUCKET`, `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | (memory) | Upload storage |
| `PUBLIC_BASE_URL` | `http://localhost:8080` | Address people use, for link previews |
| `TRUST_PROXY` | `0` | Number of proxies in front of the app, or their addresses. Leave at `0` when it is reachable directly, or visitors can fake their address. |
| `GITHUB_TOKEN` | none | Raises the GitHub limit from 60 to 5,000 requests an hour. Use a token **without access to private repos**, because anyone can ask the app to scan a link. |
| `WORKER_CONCURRENCY` | `4` | Scans at the same time per worker |
| `MAX_QUEUED_SCANS` | `500` | New scans are refused above this |
| `SCAN_TIMEOUT_SECONDS` / `SCAN_MEMORY_MB` | `30` / `768` | Limits for one scan |
| `PACKAGE_REPUTATION` | on | `0` turns off npm and PyPI lookups |
| `MAX_UPLOAD_MB` / `MAX_DOWNLOAD_MB` | `50` / `100` | Size caps |
| `REPORT_RETENTION_DAYS` | `30` | Report retention |
| `REPO_SAFETY_INLINE_WORKER` | off | Run scans inside the API process |

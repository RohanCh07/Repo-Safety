# Roadmap

Each phase ends with something that works and can be shown. Later phases build on the shared engine in `packages/core`. Phases 0 to 5 were the first build. Version 0.2 closed the gaps found in review, and "Next" is what comes after it.

## Version 0.2
- [x] Close the ways to hide a trap: padded files, NUL bytes, the git-lfs exception, files left out of GitHub's ZIP
- [x] "No known traps found" instead of "Safe", and tests that try to sneak past the scanner
- [x] Reports say which step sets a trap off: open, AI agent, git, install, build, run
- [x] New checks: AI agent config, invisible characters, package manager config, lockfiles, wrappers, code that collects secrets
- [x] Package lookups on npm and PyPI: missing, removed as malware, or days old
- [x] Backend in layers, one limited thread per scan, results cached by commit
- [x] Command line tool, MCP server, GitHub Action with SARIF, command checker
- [x] VS Code: check a link or command first. Browser: GitLab, Bitbucket, right-click
- [x] Landing page, new report page, Android share target
- [x] False-alarm check on 81 popular npm, PyPI and Go packages: 65 clear, 13 suspicious, 3 dangerous
- [ ] First deployment with a domain, then store listings (see `site.config.mjs` and `release.yml`)

The three "dangerous" ones: browser-cookie3 really does read browser cookies, and numpy and scipy ship a documentation script (MathJax) that runs text as code. The last two are false alarms worth fixing.

## Next
- [ ] Explanations by an LLM for unusual scripts, off by default and treated as an opinion next to the rules
- [ ] ZIP checks inside the browser, so the file never leaves the computer
- [ ] Private repos through a GitHub App, then a team plan
- [ ] Reports of fake recruiters and their repos, reviewed by a person before they are shown
- [ ] JetBrains plugin
- [ ] Real syntax trees (Tree-sitter) to follow data across files

Not planned: a public "verified clean" badge for READMEs. Scammers would be the first to use it.

## Phase 0: Project setup
- [x] Monorepo layout (pnpm workspaces), README, roadmap
- [x] TypeScript and Vitest config (`pnpm lint` type-checks)
- [x] Linting with oxlint (typescript-eslint doesn't support TypeScript 7 yet)
- [x] GitHub Actions: install, lint, test on every push

## Phase 1: Scanning engine (`packages/core`)
Goal: a library and a small CLI (`repo-safety scan <path-or-zip>`) that prints a report.

**Safe ingestion**
- [x] Read a folder or ZIP into an in-memory file list without executing anything
- [x] Limits: total size, file count, per-file size, path depth
- [x] Reject zip-slip (`../`, absolute paths) and zip bombs (compression ratio checks)
- [x] Skip binary and oversized files, but still record that they exist

**Rule engine**
- [x] `Rule` interface: `id`, `title`, `severity`, `check(files) => Finding[]`
- [x] `Finding`: rule id, severity, file, line, snippet, plain-English explanation

**First rules (match real attacks)**
- [x] `.vscode/tasks.json` with `runOn: folderOpen`
- [x] `.vscode/settings.json` that points to programs to run
- [x] `.devcontainer/devcontainer.json` lifecycle commands
- [x] `package.json` lifecycle scripts (`preinstall`, `install`, `postinstall`, `prepare`)
- [x] `.git/hooks/*` present in an upload, plus exec-capable `.git/config` keys
- [x] Symlinks that point outside the project

**Scoring and report**
- [x] Severity weights and verdict: any Dangerous → Dangerous; Suspicious findings → Suspicious; else no known traps
- [x] JSON report + readable terminal output

**Tests**
- [x] Harmless "malicious-like" fixtures for each rule, each must be caught with the right file and line
- [x] Benign fixtures that must produce no findings

## Phase 2: More rules and accuracy
- [x] Python: `setup.py` running commands, `pyproject.toml` in-tree build backends, executable `.pth` files
- [x] `Makefile`, shell scripts, Dockerfiles, PowerShell: download-and-run patterns
- [x] Terraform: `data "external"` (runs on plan) and `local-exec`
- [x] JetBrains `.idea/` startup tasks
- [x] Obfuscation: code hidden off-screen, encoded blobs next to a decoder, packed lines with obfuscator fingerprints
- [x] `eval` / `new Function` / `exec` on decoded or downloaded data (line-based; string literals ignored)
- [ ] Same check with real ASTs (Tree-sitter) to follow data across lines
- [x] Suspicious dependencies: typosquats of popular npm/PyPI names, Git/URL dependencies, unofficial package indexes
- [x] Non-existent or brand-new packages (added in 0.2)
- [x] False-positive pass on 21 popular repos (results below)
- [x] Performance: typical repo scans in under 30 seconds

**False-positive pass (shallow clones, Nov 2026):** express, lodash, axios, flask, requests, django, fastapi, numpy, pandas, eslint, prettier, vite, nest, vue core, tailwindcss, terraform-aws-vpc and the TypeScript repo (68k files, 12s) all come out **Safe**. react, svelte, webpack and vscode come out **Suspicious**, never Dangerous, for real install scripts, a nested folder-open task, a privileged dev container and WebAssembly blobs that are decoded at runtime. Most scans take 0.1 to 2 seconds.

## Phase 3: VS Code extension (`apps/vscode`)
- [x] Declare support for untrusted workspaces so it runs in Restricted Mode
- [x] Scan untrusted folders automatically and warn before the user trusts them
- [x] Show findings in the Problems panel with clickable file/line
- [x] Commands: scan workspace, scan a folder without opening it, scan a ZIP, show report; status bar verdict
- [ ] Integration tests with `@vscode/test-electron`
- [x] Icon and package
- [ ] Marketplace listing, publish to the VS Code Marketplace and Open VSX

## Phase 4: Web app (`apps/web`)
- [x] Fastify API: `POST /api/scans` (repo link), `POST /api/scans/upload` (ZIP), `GET /api/scans/:id`, badge endpoint
- [x] Fetch GitHub/GitLab/Bitbucket repos as archives (never `git clone`), host allowlist on every redirect (no SSRF)
- [x] BullMQ + Redis job queue, scans run in separate worker processes (inline mode for local dev)
- [x] Postgres for reports, cached by commit hash and engine version
- [x] S3-compatible storage for uploads, deleted right after scanning; reports expire after 30 days
- [x] Rate limiting, upload size caps, strict Content Security Policy
- [x] Paste-a-link / upload page and shareable report page (plain HTML/CSS/JS instead of Next.js: no build step, nothing to keep patched)
- [x] Docker Compose for local development (Postgres, Redis, S3 storage, API, 2 workers)
- [x] Tests: 27 API tests plus Postgres and Redis integration tests
- [ ] Verify the Docker Compose stack end to end (not run yet: no Docker in the build environment)
- [ ] Deploy (Fly.io / Render / a small VPS) with a domain and HTTPS
- [ ] Private repos via GitHub OAuth

## Phase 5: Browser extension (`apps/browser`)
- [x] Manifest V3, loads in Chrome and Edge; Firefox manifest settings included
- [x] Content script adds a risk badge next to the repo name on GitHub (floating badge if GitHub's markup changes)
- [x] Background worker calls the web API, polls until the scan finishes, caches briefly, sets the toolbar badge
- [x] Click the badge to open the full report
- [x] Options page for a custom server URL (https only, permission requested at save time)
- [x] Tested end to end in headless Chromium against the real API (GitHub page and download faked)
- [x] Tested on live GitHub, GitLab and Bitbucket pages in Chromium
- [x] Icons, GitLab and Bitbucket pages, separate Firefox build
- [ ] Test in Firefox, store listings

## Done looks like
- Catches every harmless test sample that imitates a known trap, with exact file and line
- Low false positives on 50 popular legitimate repos
- A typical scan finishes in under 30 seconds
- Zip bombs and path traversal uploads are rejected safely
- Every finding is explained in language a junior developer understands

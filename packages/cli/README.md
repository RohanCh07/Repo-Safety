# repo-safety

Check a project from a stranger **before** you clone, open or install it. Nothing in it is executed.

```bash
npx repo-safety https://github.com/owner/repo     # a link, before you clone
npx repo-safety ./take-home.zip                   # a ZIP, before you unpack it
npx repo-safety ./take-home                       # a folder
npx repo-safety command "curl https://... | sh"   # a command someone asked you to paste
```

> Not on npm yet. Until then, run it from this repo: `pnpm install && pnpm build && node packages/cli/dist/cli.js <target>`.

Exit codes: `0` no known traps found, `1` suspicious, `2` dangerous, `3` error or rejected input. Use `--fail-on dangerous` to only stop for clear traps, and `--format json|sarif|markdown` with `--output <file>` for other tools.

Links look dependencies up on npm and PyPI. Folders and ZIPs stay offline unless you add `--online`.

## For AI coding agents

`repo-safety mcp` is an MCP server with two tools, `scan_repo` and `check_command`, so an agent can check a project before it clones it.

```json
{ "mcpServers": { "repo-safety": { "command": "npx", "args": ["-y", "repo-safety", "mcp"] } } }
```

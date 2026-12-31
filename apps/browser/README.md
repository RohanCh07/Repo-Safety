# Repo-Safety for the browser

Puts the verdict next to the repo's name on GitHub, GitLab and Bitbucket. Click it to see what each step, such as opening the folder or installing the packages, would set off.

- **Toolbar button:** the answer for the repo in the current tab, or a place to paste a repo link or a command.
- **Right-click a repo link** and choose "Check this repo with Repo-Safety" before you open it.
- **Select a command** on any page and choose "Check this command with Repo-Safety". It is checked on your computer, not sent to the server.

## What it sends

The address of the public repo you are looking at, and the commit shown, go to your Repo-Safety server. Private repos on GitHub are never sent. When the page doesn't say that a repo is public, the extension asks for a click first. You can turn automatic checks off in the options.

## Try it

```bash
pnpm install && pnpm build
node apps/web/server/dist/api.js      # the server, on http://localhost:8080
```

- **Chrome, Edge, Brave, Opera:** open `chrome://extensions`, turn on Developer mode, click **Load unpacked** and choose `apps/browser/dist/chrome`.
- **Firefox 140 or newer:** open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on** and choose `apps/browser/dist/firefox/manifest.json`.

For a store build, set the address of your server: `REPO_SAFETY_API=https://your.domain pnpm --filter @repo-safety/browser build`.

## Files

| File | Role |
|---|---|
| `src/content.ts` | Finds the repo and commit on the page, draws the badge |
| `src/panel.ts` | The panel that opens from the badge |
| `src/popup.ts` | The toolbar popup |
| `src/result.ts` | The answer for one repo, used by both |
| `src/background.ts` | Talks to the server, right-click menu, toolbar icon |
| `src/shared.ts` | Page addresses, badge text and settings |
| `static/` | Manifest, styles, icons, options page |

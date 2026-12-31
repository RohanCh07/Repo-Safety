import { describe, expect, it } from "vitest";
import { checkReputation, commitFromGit, downloadArchive, hosts, looksLikeRepoUrl, parseRepoUrl, resolveCommit, scanRepo, SourceError } from "../src/index.js";
import { buildZip } from "../../core/test/helpers.js";

const SHA = "a".repeat(40);
const ok = (body: string | Buffer, headers: Record<string, string> = {}) => new Response(typeof body === "string" ? body : new Uint8Array(body), { status: 200, headers });
const status = (code: number, headers: Record<string, string> = {}) => new Response(null, { status: code, headers });
const repo = { host: "github", owner: "acme", repo: "x" } as const;

describe("parseRepoUrl", () => {
  it.each([
    ["https://github.com/acme/take-home", { host: "github", owner: "acme", repo: "take-home" }],
    ["github.com/acme/take-home.git", { host: "github", owner: "acme", repo: "take-home" }],
    ["acme/take-home", { host: "github", owner: "acme", repo: "take-home" }],
    ["git clone https://github.com/acme/take-home.git my-folder", { host: "github", owner: "acme", repo: "take-home" }],
    ["git@github.com:acme/take-home.git", { host: "github", owner: "acme", repo: "take-home" }],
    ["https://github.com/acme/take-home/tree/feature/x", { host: "github", owner: "acme", repo: "take-home", ref: "feature/x" }],
    ["https://github.com/acme/take-home/blob/dev/README.md", { host: "github", owner: "acme", repo: "take-home", ref: "dev" }],
    ["https://github.com/acme/take-home?tab=readme#top", { host: "github", owner: "acme", repo: "take-home" }],
    ["https://gitlab.com/acme/app/-/tree/dev", { host: "gitlab", owner: "acme", repo: "app", ref: "dev" }],
    ["https://gitlab.com/group/sub/team/app/-/tree/dev", { host: "gitlab", owner: "group/sub/team", repo: "app", ref: "dev" }],
    ["https://gitlab.com/group/sub/app", { host: "gitlab", owner: "group/sub", repo: "app" }],
    ["https://bitbucket.org/acme/app/src/main/", { host: "bitbucket", owner: "acme", repo: "app", ref: "main" }],
  ])("%s", (input, want) => expect(parseRepoUrl(input)).toEqual(want));

  it.each([
    "http://github.com/a/b", "https://evil.example/a/b", "https://github.com.evil.example/a/b", "https://user:pass@github.com/a/b",
    "https://github.com:8443/a/b", "https://169.254.169.254/latest/meta-data", "file:///etc/passwd", "https://github.com/only-owner",
    "https://github.com/a/b/tree/$(rm -rf)", "https://github.com/a/..", "https://github.com/a/b/tree/x%2F..%2F..%2Fy", "https://github.com/%E0%A4%A/b", "",
  ])("rejects %j", (input) => expect(() => parseRepoUrl(input)).toThrow(SourceError));

  it("tells links from paths", () => {
    expect(["https://github.com/a/b", "github.com/a/b", "git@github.com:a/b"].every(looksLikeRepoUrl)).toBe(true);
    expect(["./a", "a/b", "/tmp/x.zip", "C:\\x"].some(looksLikeRepoUrl)).toBe(false);
  });
});

describe("downloads", () => {
  const get = (fetch: (url: string) => Promise<Response>, max = 1000) => downloadArchive(hosts.github.archiveUrl(repo), { fetch, maxDownloadBytes: max });
  it("follow redirects only to allowed hosts", async () => {
    await expect(get(async () => status(302, { location: "https://169.254.169.254/x" }))).rejects.toThrow(/Refusing to download/);
    await expect(get(async () => status(302, { location: "http://github.com/x" }))).rejects.toThrow(/Refusing to download/);
  });
  it("stop once the size cap is passed", async () => {
    await expect(get(async () => ok("x".repeat(5000)))).rejects.toThrow(/larger than/);
  });
  it("report missing repos clearly", async () => {
    await expect(get(async () => status(404))).rejects.toThrow(/not found/);
  });
  it("send the GitHub token to GitHub only", async () => {
    const seen: Record<string, string | undefined> = {};
    const fetch = async (url: string, init?: RequestInit) => {
      seen[new URL(url).hostname] = new Headers(init?.headers).get("authorization") ?? undefined;
      return url.includes("codeload") ? status(302, { location: "https://bitbucket.org/x" }) : ok("x");
    };
    await downloadArchive(hosts.github.archiveUrl(repo), { fetch, maxDownloadBytes: 1000, githubToken: "t" });
    expect(seen).toEqual({ "codeload.github.com": "Bearer t", "bitbucket.org": undefined });
  });
});

describe("resolveCommit", () => {
  it("finds the branch in links to a folder and in branch names with a slash", async () => {
    const only = (branch: string) => async (url: string) => (url.endsWith(`/commits/${encodeURIComponent(branch)}`) || url.endsWith(`/commits/${branch}`) ? ok(SHA) : status(404));
    expect(await resolveCommit({ ...repo, ref: "main/src/app" }, { fetch: only("main") })).toBe(SHA);
    expect(await resolveCommit({ ...repo, ref: "feature/login" }, { fetch: only("feature/login") })).toBe(SHA);
    await expect(resolveCommit({ ...repo, ref: "gone/src" }, { fetch: only("main") })).rejects.toThrow(/not found/);
  });
  it("still reads public repos when the token is expired or limited", async () => {
    const fetch = async (_url: string, init?: RequestInit) => (new Headers(init?.headers).get("authorization") ? status(404) : ok(SHA));
    expect(await resolveCommit(repo, { fetch, githubToken: "expired" })).toBe(SHA);
  });
  it("falls back to git's own protocol when the API limit is reached", async () => {
    const other = "b".repeat(40);
    const refs = `001e# service=git-upload-pack\n0000015a${SHA} HEAD\0multi_ack\n003d${other} refs/heads/dev\n0000`;
    const fetch = async (url: string) => (url.includes("api.github.com") ? status(403) : ok(refs));
    expect(await resolveCommit(repo, { fetch })).toBe(SHA);
    expect(await resolveCommit({ ...repo, ref: "dev" }, { fetch })).toBe(other);
    expect(await commitFromGit({ ...repo, ref: "nope" }, { fetch })).toBeUndefined();
  });
  it("a missing repo is an error, an outage is not", async () => {
    await expect(resolveCommit(repo, { fetch: async () => status(404) })).rejects.toThrow(/not found/);
    expect(await resolveCommit(repo, { fetch: async () => status(500) })).toBeUndefined();
  });
});

describe("scanRepo", () => {
  const trap = JSON.stringify({ tasks: [{ label: "x", command: "echo hello", runOptions: { runOn: "folderOpen" } }] });
  const archive = buildZip([{ name: "x-main/.gitattributes", data: ".vscode export-ignore\ndocs export-ignore\n" }, { name: "x-main/README.md", data: "hi" }]);
  const fetch = (tree: boolean) => async (url: string) => {
    if (url.includes("/commits/")) return ok(SHA);
    if (url.includes("codeload")) return ok(archive);
    if (url.includes("/git/trees/")) return tree ? ok(JSON.stringify({ tree: [".gitattributes", "README.md", ".vscode/tasks.json", "docs/a.md"].map((path) => ({ path, type: "blob" })) })) : status(403);
    if (url === `https://raw.githubusercontent.com/acme/x/${SHA}/.vscode/tasks.json`) return ok(trap);
    return status(404);
  };

  it("fetches auto-run files that export-ignore keeps out of the archive", async () => {
    const r = await scanRepo(repo, { fetch: fetch(true) });
    expect(r.verdict).toBe("dangerous");
    expect(r.findings).toHaveLength(1);
    expect(r.findings[0]).toMatchObject({ file: ".vscode/tasks.json", url: expect.stringContaining(SHA) });
  });
  it("says so when it can't find out what was left out", async () => {
    const r = await scanRepo(repo, { fetch: fetch(false) });
    expect(r.findings[0]).toMatchObject({ title: "Some files are hidden from this scan", severity: "suspicious" });
  });
});

describe("checkReputation", () => {
  const now = Date.parse("2026-12-31T00:00:00Z");
  const file = (path: string, content: string) => ({ path, content, size: content.length, isBinary: false, isSymlink: false });
  const npm: Record<string, unknown> = {
    old: { modified: "2020-01-01T00:00:00Z", "dist-tags": { latest: "1.0.0" } },
    fresh: { modified: "2026-12-30T00:00:00Z", time: { created: "2026-12-28T00:00:00Z" }, "dist-tags": { latest: "1.0.0" } },
    expresss: { modified: "2026-12-30T00:00:00Z", time: { created: "2026-12-28T00:00:00Z" }, "dist-tags": { latest: "1.0.0" } },
    updated: { modified: "2026-12-30T00:00:00Z", time: { created: "2015-01-01T00:00:00Z" }, "dist-tags": { latest: "9.0.0" } },
    malware: { modified: "2024-01-01T00:00:00Z", "dist-tags": { latest: "0.0.1-security" } },
  };
  const calls: string[] = [];
  const fetch = async (url: string) => {
    calls.push(url);
    const name = decodeURIComponent(url.split("/").at(-1)!);
    if (name === "down") return status(503);
    return npm[name] ? ok(JSON.stringify(npm[name])) : status(404);
  };

  it("flags missing, removed and brand new packages, and nothing else", async () => {
    const deps = Object.fromEntries(["old", "fresh", "expresss", "updated", "malware", "nowhere", "down", "react"].map((n) => [n, "^1.0.0"]));
    const files = [file("package.json", JSON.stringify({ name: "app", dependencies: { ...deps, local: "workspace:*", alias: "npm:old@1" } }))];
    const found = await checkReputation(files, { fetch, now });
    expect(Object.fromEntries(found.map((f) => [f.snippet, f.severity]))).toEqual({ fresh: "suspicious", expresss: "dangerous", malware: "dangerous", nowhere: "suspicious" });
    expect(calls.some((u) => u.endsWith("/react") || u.endsWith("/local"))).toBe(false);
  });
});

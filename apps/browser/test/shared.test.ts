import { describe, expect, it } from "vitest";
import { actionBadge, badgeLabel, commitFromGitHubData, repoFromLink, repoFromPage } from "../src/shared.js";

const SHA = "a".repeat(40);

describe("repoFromPage", () => {
  it.each([
    ["/acme/take-home", undefined],
    ["/acme/take-home/", undefined],
    ["/acme/take-home/tree/dev", "dev"],
    ["/acme/take-home/tree/feature/login", "feature/login"],
    ["/acme/take-home/tree/feature%2Flogin", "feature/login"],
    ["/acme/take-home/blob/main/README.md", undefined],
    ["/acme/take-home/pulls", undefined],
  ])("GitHub %s", (path, ref) => expect(repoFromPage("github.com", path)).toEqual({ host: "github", path: "acme/take-home", ...(ref ? { ref } : {}) }));

  it.each(["/", "/acme", "/settings/profile", "/orgs/acme/repositories", "/marketplace/actions", "/<script>/x", "/%zz/x"])("ignores GitHub %s", (path) => {
    expect(repoFromPage("github.com", path)).toBeUndefined();
  });

  it("GitLab needs the page to say what the project is", () => {
    expect(repoFromPage("gitlab.com", "/acme/team")).toBeUndefined();
    expect(repoFromPage("gitlab.com", "/acme/team/app/-/tree/dev", "acme/team/app")).toEqual({ host: "gitlab", path: "acme/team/app", ref: "dev" });
  });

  it("Bitbucket, and nothing else", () => {
    expect(repoFromPage("bitbucket.org", "/acme/app/src/main/lib/x.js")).toEqual({ host: "bitbucket", path: "acme/app", ref: "main" });
    expect(repoFromPage("bitbucket.org", "/acme/workspace/overview")).toBeUndefined();
    expect(repoFromPage("github.com.evil.example", "/acme/app")).toBeUndefined();
  });
});

describe("repoFromLink", () => {
  it.each([
    ["https://github.com/acme/app", { host: "github", path: "acme/app" }],
    ["git clone https://github.com/acme/app.git", { host: "github", path: "acme/app" }],
    ["git@github.com:acme/app.git", { host: "github", path: "acme/app" }],
    ["gitlab.com/acme/team/app/-/tree/dev", { host: "gitlab", path: "acme/team/app", ref: "dev" }],
    ["https://bitbucket.org/acme/app/src/main/?at=x", { host: "bitbucket", path: "acme/app", ref: "main" }],
  ])("%s", (link, page) => expect(repoFromLink(link)).toEqual(page));
  it.each(["", "hello", "https://example.com/acme/app", "https://github.com/acme"])("refuses %j", (link) => expect(repoFromLink(link)).toBeUndefined());
});

it("reads the commit GitHub shows, but only from data about this repo", () => {
  const data = JSON.stringify({ repo: { name: "App", ownerLogin: "acme" }, refInfo: { name: "main", currentOid: SHA } });
  expect(commitFromGitHubData(data, "acme/app")).toBe(SHA);
  expect(commitFromGitHubData(data, "other/app")).toBeUndefined();
  expect(commitFromGitHubData("{}", "acme/app")).toBeUndefined();
});

it("badge text never promises safety", () => {
  expect(badgeLabel({ verdict: "dangerous", commit: SHA }).title).toContain("commit aaaaaaa");
  const clear = badgeLabel({ verdict: "clear" });
  expect(clear.text).toBe("No known traps");
  expect(clear.title).toMatch(/can't guarantee/);
  expect(actionBadge("dangerous").text).toBe("!");
});

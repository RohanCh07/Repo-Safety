import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { findRepoLink } from "../src/scripts/repo-link.js";

const dist = path.join(import.meta.dirname, "../dist");

describe.skipIf(!existsSync(dist))("built pages", () => {
  const pages = ["index.html", "report.html"].map((name) => [name, readFileSync(path.join(dist, name), "utf8")] as const);

  it.each(pages)("%s works under a strict content security policy", (_, html) => {
    expect(html).not.toMatch(/<style|\sstyle=|\son\w+=|javascript:/i);
    expect(html).not.toMatch(/<script(?![^>]*\ssrc=)/i);
  });
  it.each(pages)("%s only refers to files that exist", (_, html) => {
    const files = [...html.matchAll(/(?:href|src|data-example)="(\/[^"#?]*\.\w+)"/g)].map((m) => m[1]!);
    expect(files.length).toBeGreaterThan(5);
    for (const file of files) expect(existsSync(path.join(dist, file)), file).toBe(true);
  });
  it("links to sections that exist", () => {
    const [, html] = pages[0]!;
    for (const [, id] of html.matchAll(/href="\/?#([\w-]+)"/g)) expect(html).toContain(`id="${id}"`);
  });
  it("the first visit stays small", () => {
    const sent = readdirSync(path.join(dist, "assets")).filter((f) => /^(home|sofia|commit).*(\.br|\.woff2)$/.test(f));
    const total = sent.reduce((sum, f) => sum + statSync(path.join(dist, "assets", f)).size, 0);
    expect(total).toBeLessThan(100_000);
  });
  it("the example report shows all three traps", () => {
    const file = readdirSync(path.join(dist, "assets")).find((f) => /^example.*\.json$/.test(f))!;
    const { report } = JSON.parse(readFileSync(path.join(dist, "assets", file), "utf8")) as { report: { verdict: string; timeline: { trigger: string }[] } };
    expect(report.verdict).toBe("dangerous");
    expect(report.timeline.map((t) => t.trigger)).toEqual(["open", "install", "run"]);
  });
});

it("finds the link in what other apps share", () => {
  expect(findRepoLink([null, "Our test: https://github.com/acme/task. Good luck!", null])).toBe("https://github.com/acme/task");
  expect(findRepoLink(["https://gitlab.com/a/b/c", null])).toBe("https://gitlab.com/a/b/c");
  expect(findRepoLink([null, " ", "hello"])).toBe("hello");
  expect(findRepoLink([null, null, null])).toBeUndefined();
});

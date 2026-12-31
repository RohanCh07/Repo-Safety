import { basename, isVendored } from "../../lib/paths.js";
import { lineAt, lineText } from "../../lib/text.js";
import type { Finding, Rule } from "../../types.js";

const LOCKFILE = /^(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml)$/i;

/** Where lockfiles normally point. Everything else decides for itself what you install. */
const TRUSTED_HOSTS = new Set([
  "registry.npmjs.org", "registry.yarnpkg.com", "registry.npmmirror.com", "registry.npm.taobao.org", "npm.pkg.github.com",
  "github.com", "codeload.github.com", "gitlab.com", "bitbucket.org", "npm.jsr.io", "pkg.pr.new",
]);

/**
 * People review package.json and skip the lockfile, but the lockfile decides
 * which server each package really comes from.
 */
export const lockfilesRule: Rule = {
  id: "lockfile-source",
  title: "Lockfile that downloads from another server",
  description: "Finds package-lock.json, yarn.lock and pnpm-lock.yaml entries that point outside the npm registry.",
  check(ctx) {
    const findings: Finding[] = [];
    for (const file of ctx.files) {
      if (!file.content || !LOCKFILE.test(basename(file.path)) || isVendored(file.path) || ctx.isFixture(file.path)) continue;
      const hosts = new Map<string, { offset: number; count: number }>();
      for (const m of file.content.matchAll(/(?:"resolved":\s*"|resolved\s+"|tarball:\s*'?)(?:git\+)?https?:\/\/([^/"'\s:@]+)/g)) {
        const host = m[1]!.toLowerCase();
        if (TRUSTED_HOSTS.has(host)) continue;
        const seen = hosts.get(host);
        if (seen) seen.count++;
        else hosts.set(host, { offset: m.index, count: 1 });
      }
      for (const [host, { offset, count }] of [...hosts].slice(0, 5)) {
        const line = lineAt(file.content, offset);
        findings.push({
          ruleId: "lockfile-source",
          severity: "suspicious",
          trigger: "install",
          title: "Lockfile downloads packages from another server",
          explanation:
            `${file.path} fetches ${count === 1 ? "a package" : `${count} packages`} from ${host} instead of the npm registry. ` +
            "package.json doesn't show this, so it is easy to miss.",
          recommendation: "Delete the lockfile and install again from the official registry, unless you know this server.",
          file: file.path,
          line,
          snippet: lineText(file.content, line),
        });
      }
    }
    return findings;
  },
};

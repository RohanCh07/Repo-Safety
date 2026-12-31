import { lookalikeOf, POPULAR_NPM, POPULAR_PYPI, type Finding, type ScannedFile } from "@repo-safety/core";
import type { FetchLike } from "../http.js";
import { listDependencies, type Dependency } from "./dependencies.js";
import { lookupPackage, type PackageFacts } from "./lookup.js";

const RULE_ID = "package-reputation";
const MAX_LOOKUPS = 80;
const CONCURRENCY = 10;
const BUDGET_MS = 12_000;
const NEW_PACKAGE_DAYS = 30;

/**
 * Ask npm and PyPI about the project's own dependencies: missing, removed as
 * malware, or published only days ago. Best effort: no answer means no finding.
 */
export async function checkReputation(files: ScannedFile[], opts: { fetch?: FetchLike; now?: number } = {}): Promise<Finding[]> {
  const now = opts.now ?? Date.now();
  const queue = listDependencies(files).slice(0, MAX_LOOKUPS);
  const deadline = Date.now() + BUDGET_MS;
  const findings: Finding[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (next < queue.length && Date.now() < deadline) {
        const dep = queue[next++]!;
        const facts = await lookupPackage(dep.ecosystem, dep.name, { fetch: opts.fetch, now });
        const finding = facts && judge(dep, facts, now);
        if (finding) findings.push(finding);
      }
    }),
  );
  return findings;
}

function judge(dep: Dependency, facts: PackageFacts, now: number): Finding | undefined {
  const registry = dep.ecosystem === "npm" ? "npm" : "PyPI";
  const base = { ruleId: RULE_ID, trigger: "install" as const, file: dep.file, ...(dep.line ? { line: dep.line } : {}), snippet: dep.name };

  if (facts.removedForSecurity) {
    return {
      ...base,
      severity: "dangerous",
      title: "Package was removed from npm because it was malware",
      explanation: `npm took down "${dep.name}" for security reasons and left an empty placeholder. A project that still asks for it was probably built around the malicious version.`,
      recommendation: "Do not install this project.",
    };
  }
  if (!facts.exists) {
    return {
      ...base,
      severity: "suspicious",
      title: `Package does not exist on ${registry}`,
      explanation: `"${dep.name}" isn't on ${registry}. It may be private or already removed, and anyone could publish something under that name at any time.`,
      recommendation: "Ask where this package comes from, and don't install the project until you know.",
    };
  }
  const days = facts.createdAt ? Math.floor((now - facts.createdAt.getTime()) / 86_400_000) : undefined;
  if (days === undefined || days >= NEW_PACKAGE_DAYS) return undefined;
  const twin = lookalikeOf(dep.name, dep.ecosystem === "npm" ? POPULAR_NPM : POPULAR_PYPI);
  const age = days < 1 ? "today" : `${days} day${days === 1 ? "" : "s"} ago`;
  return {
    ...base,
    severity: twin ? "dangerous" : "suspicious",
    title: twin ? `Brand new package that imitates "${twin}"` : "Package was first published only days ago",
    explanation:
      `"${dep.name}" first appeared on ${registry} ${age}. ` +
      (twin ? `Its name is one letter away from "${twin}", which is how attackers trick people into installing malware.` : "Malicious packages are usually found and removed within weeks, so a new one hasn't been checked by many people yet."),
    recommendation: twin ? `Do not install this project. The package it should use is "${twin}".` : `Look the package up on ${registry} and check who published it before you install.`,
  };
}

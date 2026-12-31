import { getCapped, type FetchLike } from "../http.js";

export type Ecosystem = "npm" | "pypi";

export interface PackageFacts {
  exists: boolean;
  /** When the first version was published. Undefined when unknown. */
  createdAt?: Date;
  /** npm replaced this package with a placeholder because it was malware. */
  removedForSecurity?: boolean;
}

const DAY = 86_400_000;
/** Packages untouched for this long can't be brand new, so one small request settles it. */
const RECENT = 45 * DAY;

/** Undefined means the registry didn't answer. That is not evidence of anything. */
export async function lookupPackage(eco: Ecosystem, name: string, opts: { fetch?: FetchLike; now?: number } = {}): Promise<PackageFacts | undefined> {
  try {
    return await (eco === "npm" ? lookupNpm(name, opts) : lookupPypi(name, opts));
  } catch {
    return undefined;
  }
}

async function lookupNpm(name: string, { fetch, now = Date.now() }: { fetch?: FetchLike; now?: number }): Promise<PackageFacts | undefined> {
  const url = `https://registry.npmjs.org/${name.replace("/", "%2F")}`;
  const short = await getCapped(url, { fetch, accept: "application/vnd.npm.install-v1+json", maxBytes: 30 * 1024 * 1024 });
  if (short.status === 404) return { exists: false };
  if (short.status !== 200) return undefined;
  const doc = JSON.parse(short.body.toString("utf8")) as { modified?: string; "dist-tags"?: Record<string, string> };
  if (/-security(\.\d+)?$/.test(doc["dist-tags"]?.["latest"] ?? "")) return { exists: true, removedForSecurity: true };
  const modified = doc.modified ? new Date(doc.modified) : undefined;
  if (modified && now - modified.getTime() > RECENT) return { exists: true, createdAt: modified };

  // Recently changed: only the full document says when the package first appeared.
  const full = await getCapped(url, { fetch, maxBytes: 30 * 1024 * 1024 });
  if (full.status !== 200) return { exists: true };
  const created = (JSON.parse(full.body.toString("utf8")) as { time?: { created?: string } }).time?.created;
  return { exists: true, ...(created ? { createdAt: new Date(created) } : {}) };
}

async function lookupPypi(name: string, { fetch }: { fetch?: FetchLike }): Promise<PackageFacts | undefined> {
  const res = await getCapped(`https://pypi.org/pypi/${encodeURIComponent(name)}/json`, { fetch, maxBytes: 30 * 1024 * 1024 });
  if (res.status === 404) return { exists: false };
  if (res.status !== 200) return undefined;
  const releases = (JSON.parse(res.body.toString("utf8")) as { releases?: Record<string, { upload_time_iso_8601?: string }[]> }).releases ?? {};
  const times = Object.values(releases).flat().map((f) => Date.parse(f.upload_time_iso_8601 ?? "")).filter((t) => !Number.isNaN(t));
  return { exists: true, ...(times.length ? { createdAt: new Date(times.reduce((a, b) => Math.min(a, b))) } : {}) };
}

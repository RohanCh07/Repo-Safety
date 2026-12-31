import { SourceError } from "./errors.js";
import { plainGet } from "./plain-get.js";

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

/**
 * Every host this package may contact, including redirect targets. Requests
 * are checked against this list on every hop, so a user-supplied link can
 * never reach internal services (SSRF).
 */
const ALLOWED_HOSTS = new Set([
  "github.com", "api.github.com", "codeload.github.com", "raw.githubusercontent.com",
  "gitlab.com",
  "bitbucket.org", "api.bitbucket.org", "bbuseruploads.s3.amazonaws.com",
  "registry.npmjs.org", "pypi.org",
]);

const MAX_REDIRECTS = 5;

export interface RequestOptions {
  fetch?: FetchLike;
  githubToken?: string;
  accept?: string;
  /** Stop reading after this many bytes. */
  maxBytes: number;
  /** Return what was read so far instead of failing when maxBytes is reached. */
  truncate?: boolean;
  timeoutMs?: number;
}

export interface CappedResponse {
  status: number;
  body: Buffer;
}

/** GET with an allowlist, manual redirects, a hard byte cap and a deadline. */
export async function getCapped(url: string, opts: RequestOptions): Promise<CappedResponse> {
  const res = await request(url, opts);
  // GitHub answers "not found" when a token is expired or limited to other
  // repos, even for public ones. Ask again the way an ordinary visitor would.
  if (opts.githubToken && (res.status === 401 || res.status === 403 || res.status === 404)) return request(url, { ...opts, githubToken: undefined });
  return res;
}

async function request(url: string, opts: RequestOptions): Promise<CappedResponse> {
  const get = opts.fetch ?? plainGet;
  const signal = AbortSignal.timeout(opts.timeoutMs ?? 10_000);
  let current = url;
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const u = new URL(current);
      if (u.protocol !== "https:" || u.port || !ALLOWED_HOSTS.has(u.hostname)) throw new SourceError(`Refusing to download from ${u.hostname}.`);
      const res = await get(current, { redirect: "manual", signal, headers: headersFor(u.hostname, opts) });
      if (res.status >= 300 && res.status < 400) {
        const next = res.headers.get("location");
        await res.body?.cancel();
        if (!next) throw new SourceError("Download redirected without a location.", 502);
        current = new URL(next, current).toString();
        continue;
      }
      return { status: res.status, body: await readCapped(res, opts) };
    }
  } catch (err) {
    if (signal.aborted) throw new SourceError("The download took too long. Please try again.", 504);
    throw err;
  }
  throw new SourceError("Too many redirects.", 502);
}

function headersFor(host: string, opts: RequestOptions): Record<string, string> {
  const github = host === "github.com" || host === "api.github.com" || host === "codeload.github.com" || host === "raw.githubusercontent.com";
  return {
    "user-agent": "repo-safety",
    ...(opts.accept ? { accept: opts.accept } : {}),
    ...(github && opts.githubToken ? { authorization: `Bearer ${opts.githubToken}` } : {}),
  };
}

async function readCapped(res: Response, { maxBytes, truncate }: RequestOptions): Promise<Buffer> {
  const tooLarge = () => new SourceError(`Repository archive is larger than ${Math.round(maxBytes / 1048576)} MB.`, 413);
  if (!res.body) return Buffer.alloc(0);
  if (!truncate && Number(res.headers.get("content-length") ?? 0) > maxBytes) {
    await res.body.cancel();
    throw tooLarge();
  }
  const chunks: Uint8Array[] = [];
  let total = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    chunks.push(value);
    if (total > maxBytes) {
      await reader.cancel();
      if (!truncate) throw tooLarge();
      break;
    }
  }
  return Buffer.concat(chunks);
}

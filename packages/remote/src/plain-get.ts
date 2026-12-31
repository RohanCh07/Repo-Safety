import { request } from "node:https";
import { Readable } from "node:stream";
import { createGunzip } from "node:zlib";

/**
 * A plain HTTPS GET that returns a standard Response and never follows
 * redirects. Node's own fetch always adds "Sec-Fetch-Mode: cors", as if a web
 * page was asking, and GitLab refuses to send archives to those (HTTP 406).
 */
export function plainGet(url: string, init: { headers?: HeadersInit; signal?: AbortSignal | null } = {}): Promise<Response> {
  return new Promise((resolve, reject) => {
    const req = request(url, { headers: { "accept-encoding": "gzip", ...Object.fromEntries(new Headers(init.headers)) }, ...(init.signal ? { signal: init.signal } : {}) }, (res) => {
      const headers = new Headers();
      for (const [name, value] of Object.entries(res.headers)) if (value !== undefined) headers.set(name, String(value));
      let body: Readable = res;
      if (headers.get("content-encoding") === "gzip") {
        // The byte cap in getCapped counts what comes out, so this can't be used as a bomb.
        body = res.pipe(createGunzip());
        res.on("error", (err) => body.destroy(err));
        headers.delete("content-encoding");
        headers.delete("content-length");
      }
      const status = res.statusCode ?? 502;
      const empty = status === 204 || status === 205 || status === 304;
      if (empty) res.resume();
      resolve(new Response(empty ? null : (Readable.toWeb(body) as ReadableStream<Uint8Array>), { status, headers }));
    });
    req.on("error", reject);
    req.end();
  });
}

import type { ScannedFile } from "../types.js";
import { mustReadAsText } from "./classify.js";

/** Heuristic binary detection: NUL bytes or many control characters. */
export function looksBinary(buf: Buffer): boolean {
  const n = Math.min(buf.length, 8000);
  if (n === 0) return false;
  let control = 0;
  for (let i = 0; i < n; i++) {
    const b = buf[i]!;
    if (b === 0) return true;
    if (b < 7 || (b > 13 && b < 32)) control++;
  }
  return control / n > 0.1;
}

/** `.ts` is also the extension of MPEG video, which has a sync byte every 188 bytes. */
function isMpegVideo(buf: Buffer): boolean {
  return buf.length >= 188 * 3 && buf[0] === 0x47 && buf[188] === 0x47 && buf[376] === 0x47;
}

/** Decode the way editors do: honour byte order marks, including UTF-16. */
export function decodeText(buf: Buffer): string {
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) return buf.subarray(2).toString("utf16le");
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    const even = buf.subarray(2, 2 + ((buf.length - 2) & ~1));
    return Buffer.from(even).swap16().toString("utf16le");
  }
  const s = buf.toString("utf8");
  return s.charCodeAt(0) === 0xfeff ? s.slice(1) : s;
}

function hasUtf16Bom(buf: Buffer): boolean {
  return buf.length >= 2 && ((buf[0] === 0xff && buf[1] === 0xfe) || (buf[0] === 0xfe && buf[1] === 0xff));
}

export function toScannedFile(path: string, buf: Buffer): ScannedFile {
  const base = { path, size: buf.length, isSymlink: false };
  const utf16 = hasUtf16Bom(buf);
  if (mustReadAsText(path) && !isMpegVideo(buf)) {
    const text = decodeText(buf);
    const nul = !utf16 && text.includes("\0");
    // Tools ignore NULs inside comments, so match against the text without them.
    return { ...base, isBinary: false, content: nul ? text.replaceAll("\0", "") : text, ...(nul ? { hasNulBytes: true } : {}) };
  }
  if (!utf16 && looksBinary(buf)) return { ...base, isBinary: true, skipped: "binary" };
  return { ...base, isBinary: false, content: decodeText(buf) };
}

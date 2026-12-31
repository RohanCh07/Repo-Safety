import { constants } from "node:fs";
import { lstat, open, readdir, readlink, stat } from "node:fs/promises";
import path from "node:path";
import type { ScannedFile } from "../types.js";
import { byteCap, isAutorunFile } from "./classify.js";
import { IngestError, type IngestLimits } from "./limits.js";
import { safeRelativePath } from "./paths.js";
import { toScannedFile } from "./text.js";

const READ_CONCURRENCY = 32;

/**
 * Folders that are huge and never hold auto-run config: git's object store
 * and installed dependencies. `.git/hooks` and `.git/config` are still read.
 */
const SKIP_DIRS = /(^|\/)(\.git\/(objects|lfs|logs|refs|modules)|node_modules)$/i;

/**
 * Read a folder from disk. Symlinks are recorded but never followed, so a
 * link to ~/.ssh cannot pull files from outside the folder into the scan.
 */
export async function readFolder(root: string, limits: IngestLimits): Promise<ScannedFile[]> {
  const rootStat = await stat(root).catch(() => undefined);
  if (!rootStat?.isDirectory()) {
    throw new IngestError("not-found", `Not a folder: ${root}`);
  }

  const files: ScannedFile[] = [];
  let entries = 0;
  let totalBytes = 0;
  const queue: string[] = [""]; // read with an index: shift() is slow on wide trees
  const pending: { rel: string; abs: string; index: number }[] = [];

  for (let q = 0; q < queue.length; q++) {
    const rel = queue[q]!;
    const abs = path.join(root, rel);
    const dirents = await readdir(abs, { withFileTypes: true });
    dirents.sort((a, b) => a.name.localeCompare(b.name));

    for (const d of dirents) {
      if (++entries > limits.maxEntries) {
        throw new IngestError("too-many-entries", `Folder has more than ${limits.maxEntries} entries.`);
      }
      const childRel = safeRelativePath(rel ? `${rel}/${d.name}` : d.name, limits.maxDepth);
      const childAbs = path.join(root, childRel);

      if (d.isSymbolicLink()) {
        const target = await readlink(childAbs).catch(() => "");
        files.push({ path: childRel, size: 0, isBinary: false, isSymlink: true, linkTarget: target, skipped: "symlink" });
        continue;
      }
      if (d.isDirectory()) {
        if (!SKIP_DIRS.test(childRel)) queue.push(childRel);
        continue;
      }
      if (!d.isFile()) continue; // sockets, FIFOs, devices: ignore

      pending.push({ rel: childRel, abs: childAbs, index: files.length });
      files.push({ path: childRel, size: 0, isBinary: false, isSymlink: false });
    }
  }

  // Files that can run by themselves go first, so padding the folder with
  // junk can't use up the byte budget before they are read.
  const jobs = [...pending.filter((j) => isAutorunFile(j.rel)), ...pending.filter((j) => !isAutorunFile(j.rel))];

  // Read file contents in parallel; the walk above only collected paths.
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const job = jobs[next++]!;
      const st = await lstat(job.abs).catch(() => undefined);
      if (!st?.isFile()) continue;
      const cap = byteCap(job.rel, limits);
      // Local folders are the user's own disk, so going over budget doesn't
      // abort: the file is listed but not read. (ZIP uploads still abort.)
      if (st.size > cap || totalBytes + st.size > limits.maxTotalBytes) {
        files[job.index] = { path: job.rel, size: st.size, isBinary: false, isSymlink: false, skipped: "too-large" };
        continue;
      }
      totalBytes += st.size;
      const data = await readCapped(job.abs, st.size).catch(() => undefined);
      files[job.index] = data
        ? toScannedFile(job.rel, data)
        : { path: job.rel, size: st.size, isBinary: false, isSymlink: false, skipped: "unreadable" };
    }
  };
  await Promise.all(Array.from({ length: READ_CONCURRENCY }, worker));
  return files;
}

/** Read at most `cap` bytes, even if the file grows while we read it. */
async function readCapped(file: string, cap: number): Promise<Buffer> {
  // O_NOFOLLOW: if the file was swapped for a symlink after the walk, refuse to read it.
  const fh = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const buf = Buffer.alloc(cap + 1);
    let offset = 0;
    while (offset < buf.length) {
      const { bytesRead } = await fh.read(buf, offset, buf.length - offset, offset);
      if (bytesRead === 0) break;
      offset += bytesRead;
    }
    return buf.subarray(0, Math.min(offset, cap));
  } finally {
    await fh.close();
  }
}

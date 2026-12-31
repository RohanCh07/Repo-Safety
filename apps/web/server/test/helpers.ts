import { InlineQueue } from "../src/queue/inline.js";
import { InProcessScanner } from "../src/scanner/in-process.js";
import type { Scanner } from "../src/scanner/index.js";
import { processScan } from "../src/scans/processor.js";
import { ScanService } from "../src/scans/service.js";
import { MemoryScanStore } from "../src/storage/scans/memory.js";
import { MemoryUploadStore } from "../src/storage/uploads/memory.js";
import { buildZip } from "../../../../packages/core/test/helpers.js";

export { buildZip };
export const SHA = "a".repeat(40);

export const trapZip = buildZip([
  { name: "take-home-main/README.md", data: "# Task\n" },
  { name: "take-home-main/.vscode/tasks.json", data: JSON.stringify({ tasks: [{ label: "x", command: "echo hello", runOptions: { runOn: "folderOpen" } }] }, null, 2) },
]);

/** A fake GitHub with one repo whose head commit tests can move. */
export function fakeGitHub() {
  const state = { head: SHA, downloads: 0, commitCalls: 0, apiStatus: 200 };
  const fetch = async (url: string) => {
    if (url.startsWith("https://api.github.com/")) {
      state.commitCalls++;
      return new Response(state.apiStatus === 200 ? state.head : null, { status: state.apiStatus });
    }
    if (url.startsWith("https://codeload.github.com/")) {
      state.downloads++;
      return new Response(new Uint8Array(trapZip), { status: 200 });
    }
    return new Response(null, { status: 404 });
  };
  return { state, fetch };
}

export function setup(opts: { fetch?: (url: string) => Promise<Response>; scanner?: Scanner; maxQueued?: number } = {}) {
  const github = fakeGitHub();
  const fetch = opts.fetch ?? github.fetch;
  const scans = new MemoryScanStore();
  const uploads = new MemoryUploadStore();
  const scanner = opts.scanner ?? new InProcessScanner({ maxDownloadBytes: 10_000_000, reputation: false }, fetch);
  const queue = new InlineQueue((job, attempt) => processScan(job, { scans, uploads, scanner }, attempt), { maxQueued: opts.maxQueued });
  const service = new ScanService({ scans, uploads, queue, fetch });
  return { github: github.state, scans, uploads, scanner, queue, service };
}

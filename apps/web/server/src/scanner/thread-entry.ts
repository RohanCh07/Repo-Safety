import { parentPort, workerData } from "node:worker_threads";
import { IngestError, type ScanReport } from "@repo-safety/core";
import { SourceError } from "@repo-safety/remote";
import type { ScanInput, ScanSettings } from "./index.js";
import { runScan } from "./run-scan.js";

export type ThreadMessage =
  | { type: "collected" }
  | { type: "report"; report: ScanReport }
  | { type: "error"; name: string; message: string; code?: string; status?: number };

const { input, settings } = workerData as { input: ScanInput; settings: ScanSettings };
const send = (msg: ThreadMessage) => parentPort!.postMessage(msg);

// Buffers arrive as plain Uint8Arrays.
if (input.kind === "zip") input.data = Buffer.from(input.data);

try {
  send({ type: "report", report: await runScan(input, settings, { onCollected: () => send({ type: "collected" }) }) });
} catch (err) {
  const e = err as Error;
  send({
    type: "error",
    name: e.name,
    message: e.message,
    ...(e instanceof IngestError ? { code: e.code } : {}),
    ...(e instanceof SourceError ? { status: e.status } : {}),
  });
}

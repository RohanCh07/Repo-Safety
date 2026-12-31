import { Worker } from "node:worker_threads";
import { IngestError, type ScanReport } from "@repo-safety/core";
import { SourceError } from "@repo-safety/remote";
import { ScanLimitError, type ScanInput, type Scanner, type ScanSettings } from "./index.js";
import type { ThreadMessage } from "./thread-entry.js";

const COLLECT_TIMEOUT_MS = 90_000;
/** The only environment variables a scan thread can see: no database or storage secrets. */
const PASSED_ENV = ["HTTPS_PROXY", "HTTP_PROXY", "NO_PROXY", "NODE_USE_ENV_PROXY", "NODE_EXTRA_CA_CERTS"];

/**
 * Runs every scan in its own thread that is thrown away afterwards, with a
 * time and memory limit. Input built to stall a pattern or fill memory ends
 * that one scan and leaves the server responsive.
 */
export class ThreadScanner implements Scanner {
  constructor(
    private readonly settings: ScanSettings,
    private readonly limits: { timeoutMs: number; memoryMb: number },
  ) {}

  scan(input: ScanInput): Promise<ScanReport> {
    return new Promise((resolve, reject) => {
      const env = Object.fromEntries(PASSED_ENV.flatMap((k) => (process.env[k] ? [[k, process.env[k]]] : [])));
      const thread = new Worker(new URL("./thread-entry.js", import.meta.url), {
        workerData: { input, settings: this.settings },
        env,
        resourceLimits: { maxOldGenerationSizeMb: this.limits.memoryMb },
      });
      const stop = (settle: () => void) => {
        clearTimeout(timer);
        thread.removeAllListeners();
        thread.on("error", () => undefined); // a late out-of-memory error must not crash the server
        void thread.terminate();
        settle();
      };
      const expire = (what: string) => () => stop(() => reject(new ScanLimitError(what)));
      let timer = setTimeout(expire("The download took too long."), COLLECT_TIMEOUT_MS);

      thread.on("message", (msg: ThreadMessage) => {
        if (msg.type === "collected") {
          clearTimeout(timer);
          timer = setTimeout(expire("The scan took too long, which ordinary projects don't cause."), this.limits.timeoutMs);
        } else if (msg.type === "report") stop(() => resolve(msg.report));
        else stop(() => reject(rebuildError(msg)));
      });
      thread.on("error", (err: Error & { code?: string }) =>
        stop(() => reject(err.code === "ERR_WORKER_OUT_OF_MEMORY" ? new ScanLimitError("The scan ran out of memory, which ordinary projects don't cause.") : err)),
      );
      thread.on("exit", (code) => stop(() => reject(new Error(`Scan thread stopped early (exit code ${code}).`))));
    });
  }
}

/** Error classes don't survive the trip between threads, so they are sent as data. */
function rebuildError(msg: Extract<ThreadMessage, { type: "error" }>): Error {
  if (msg.name === "IngestError") return new IngestError(msg.code as IngestError["code"], msg.message);
  if (msg.name === "SourceError") return new SourceError(msg.message, msg.status);
  return new Error(msg.message);
}

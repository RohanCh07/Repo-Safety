import type { ToHost } from "../protocol.js";

declare function acquireVsCodeApi(): { postMessage(message: unknown): void };

const api = acquireVsCodeApi();
export const send = (message: ToHost) => api.postMessage(message);

/** Listen for messages, then tell the extension that this page is ready for them. */
export function listen<T>(onMessage: (message: T) => void) {
  addEventListener("message", (e: MessageEvent<T>) => onMessage(e.data));
  send({ type: "ready" });
}

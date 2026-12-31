import type { SafeStep, ScanReport } from "@repo-safety/core";

export interface Scan {
  id: string;
  status: "queued" | "running" | "done" | "failed";
  target: string;
  createdAt: string;
  report?: ScanReport;
  safeOpen?: SafeStep[];
  error?: string;
}

async function call(path: string, init?: RequestInit): Promise<Scan> {
  let res: Response;
  try {
    res = await fetch(path, init);
  } catch {
    throw new Error("The server can't be reached. Check your connection and try again.");
  }
  const body = (await res.json().catch(() => ({}))) as Scan;
  if (!res.ok) throw new Error(body.error ?? `The server answered with an error (${res.status}). Try again in a minute.`);
  return body;
}

export const startScan = (url: string) => call("/api/scans", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url }) });
export const getScan = (path: string) => call(path);

export function uploadZip(file: File) {
  const body = new FormData();
  body.append("file", file);
  return call("/api/scans/upload", { method: "POST", body });
}

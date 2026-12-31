export interface S3Config {
  endpoint?: string;
  region: string;
  bucket: string;
  accessKeyId?: string;
  secretAccessKey?: string;
}

export interface Config {
  port: number;
  host: string;
  publicBaseUrl: string;
  /** Which proxies may set X-Forwarded-For. See parseTrustProxy. */
  trustProxy: boolean | number | string[];
  databaseUrl?: string;
  redisUrl?: string;
  s3?: S3Config;
  githubToken?: string;
  /** Run scans inside the API process (local dev without Redis). */
  inlineWorker: boolean;
  workerConcurrency: number;
  /** New scans are refused with 503 once this many are waiting. */
  maxQueuedScans: number;
  scanTimeoutMs: number;
  scanMemoryMb: number;
  /** Look dependencies up on npm and PyPI. */
  reputation: boolean;
  maxUploadBytes: number;
  maxDownloadBytes: number;
  reportRetentionDays: number;
  rateLimitPerMinute: number;
}

const MB = 1024 * 1024;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const num = (name: string, fallback: number) => {
    const raw = env[name];
    if (!raw) return fallback;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) throw new Error(`${name} must be a positive number, got "${raw}".`);
    return n;
  };
  return {
    port: num("PORT", 8080),
    host: env.HOST ?? "0.0.0.0",
    publicBaseUrl: (env.PUBLIC_BASE_URL ?? "http://localhost:8080").replace(/\/+$/, ""),
    trustProxy: parseTrustProxy(env.TRUST_PROXY),
    databaseUrl: env.DATABASE_URL,
    redisUrl: env.REDIS_URL,
    s3: env.S3_BUCKET
      ? {
          endpoint: env.S3_ENDPOINT,
          region: env.S3_REGION ?? "us-east-1",
          bucket: env.S3_BUCKET,
          accessKeyId: env.S3_ACCESS_KEY_ID,
          secretAccessKey: env.S3_SECRET_ACCESS_KEY,
        }
      : undefined,
    githubToken: env.GITHUB_TOKEN || undefined,
    inlineWorker: env.REPO_SAFETY_INLINE_WORKER === "1" || !env.REDIS_URL,
    workerConcurrency: num("WORKER_CONCURRENCY", 4),
    maxQueuedScans: num("MAX_QUEUED_SCANS", 500),
    scanTimeoutMs: num("SCAN_TIMEOUT_SECONDS", 30) * 1000,
    scanMemoryMb: num("SCAN_MEMORY_MB", 768),
    reputation: env.PACKAGE_REPUTATION !== "0",
    maxUploadBytes: num("MAX_UPLOAD_MB", 50) * MB,
    maxDownloadBytes: num("MAX_DOWNLOAD_MB", 100) * MB,
    reportRetentionDays: num("REPORT_RETENTION_DAYS", 30),
    rateLimitPerMinute: num("RATE_LIMIT_PER_MINUTE", 20),
  };
}

/**
 * Off by default: with it on, any visitor could send a made-up
 * X-Forwarded-For header and get a fresh rate limit for every request. Set it
 * to the number of proxies in front of the app, or to their addresses.
 */
export function parseTrustProxy(raw: string | undefined): boolean | number | string[] {
  if (!raw || raw === "0" || raw === "false") return false;
  if (raw === "true") return true;
  if (/^\d+$/.test(raw)) return Number(raw);
  return raw.split(",").map((s) => s.trim()).filter(Boolean);
}

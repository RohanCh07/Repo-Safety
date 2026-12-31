/** Where uploaded ZIPs wait for a worker. They are deleted right after scanning. */
export interface UploadStore {
  put(key: string, data: Buffer): Promise<void>;
  /** Undefined when the upload doesn't exist (anymore). Throws on storage errors. */
  get(key: string): Promise<Buffer | undefined>;
  delete(key: string): Promise<void>;
}

import type { UploadStore } from "./index.js";

export class MemoryUploadStore implements UploadStore {
  private readonly items = new Map<string, Buffer>();

  async put(key: string, data: Buffer) {
    this.items.set(key, data);
  }
  async get(key: string) {
    return this.items.get(key);
  }
  async delete(key: string) {
    this.items.delete(key);
  }
  get size() {
    return this.items.size;
  }
}

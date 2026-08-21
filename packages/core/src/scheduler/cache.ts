import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { sha256 } from "../hash.js";
import type { GenerateRequest, GenerateResponse } from "../model.js";

export type CacheStore = {
  get(key: string): Promise<GenerateResponse | undefined>;
  set(key: string, value: GenerateResponse): Promise<void>;
};

export function cacheKey(modelId: string, req: GenerateRequest): string {
  return sha256({ modelId, req });
}

export class MemoryCache implements CacheStore {
  private readonly map = new Map<string, GenerateResponse>();
  async get(key: string): Promise<GenerateResponse | undefined> {
    return this.map.get(key);
  }
  async set(key: string, value: GenerateResponse): Promise<void> {
    this.map.set(key, value);
  }
}

export class FileCache implements CacheStore {
  constructor(private readonly dir: string) {}

  async get(key: string): Promise<GenerateResponse | undefined> {
    try {
      const raw = await readFile(this.path(key), "utf8");
      return JSON.parse(raw) as GenerateResponse;
    } catch {
      return undefined;
    }
  }

  async set(key: string, value: GenerateResponse): Promise<void> {
    const p = this.path(key);
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p, JSON.stringify(value), "utf8");
  }

  private path(key: string): string {
    return `${this.dir}/${key.slice(0, 2)}/${key}.json`;
  }
}

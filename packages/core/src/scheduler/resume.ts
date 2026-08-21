import { appendFile, mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { TrialRecord } from "./types.js";

export class JsonlLog {
  constructor(private readonly path: string) {}

  async load(): Promise<Map<string, TrialRecord>> {
    try {
      const raw = await readFile(this.path, "utf8");
      const map = new Map<string, TrialRecord>();
      for (const line of raw.split("\n")) {
        if (!line.trim()) continue;
        const rec = JSON.parse(line) as TrialRecord;
        map.set(rec.id, rec);
      }
      return map;
    } catch {
      return new Map();
    }
  }

  async append(record: TrialRecord): Promise<void> {
    await mkdir(dirname(this.path), { recursive: true });
    await appendFile(this.path, `${JSON.stringify(record)}\n`, "utf8");
  }
}

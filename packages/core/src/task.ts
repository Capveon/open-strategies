export type Json =
  | null
  | boolean
  | number
  | string
  | Json[]
  | { readonly [key: string]: Json };

export type Task = {
  readonly id: string;
  readonly input: Json;
  readonly target?: Json;
  readonly metadata?: Readonly<Record<string, Json>>;
};

export function parseTask(value: unknown): Task {
  if (typeof value !== "object" || value === null) {
    throw new TypeError("task must be an object");
  }
  const rec = value as Record<string, unknown>;
  if (typeof rec.id !== "string" || rec.id.length === 0) {
    throw new TypeError("task.id must be a non-empty string");
  }
  if (!("input" in rec)) throw new TypeError("task.input is required");
  const task: {
    id: string;
    input: Json;
    target?: Json;
    metadata?: Readonly<Record<string, Json>>;
  } = { id: rec.id, input: rec.input as Json };
  if ("target" in rec) task.target = rec.target as Json;
  if (rec.metadata !== undefined) {
    if (typeof rec.metadata !== "object" || rec.metadata === null || Array.isArray(rec.metadata)) {
      throw new TypeError("task.metadata must be an object");
    }
    task.metadata = rec.metadata as Record<string, Json>;
  }
  return task;
}

import { cpus } from "node:os";
import type { Grade } from "../grader.js";
import type { TranscriptEvent } from "../transcript.js";
import type { Usage } from "../model.js";

export const LIBRARY_VERSION = "0.1.0";

export type TrialStatus = "ok" | "timeout" | "error" | "aborted";

export type TrialRecord = {
  readonly id: string;
  readonly experiment: string;
  readonly strategyId: string;
  readonly envId: string;
  readonly modelId: string;
  readonly taskId: string;
  readonly epoch: number;
  readonly status: TrialStatus;
  readonly grades: readonly Grade[];
  readonly transcript: readonly TranscriptEvent[];
  readonly usage: Usage;
  readonly latencyMs: number;
  readonly error?: string;
};

export type Job = {
  readonly armIndex: number;
  readonly strategyId: string;
  readonly taskId: string;
  readonly epoch: number;
};

export type Concurrency = {
  readonly model: number;
  readonly judge: number;
  readonly sandbox: number;
  readonly cpu: number;
};

export const DEFAULT_CONCURRENCY: Concurrency = {
  model: 32,
  judge: 16,
  sandbox: 32,
  cpu: Math.max(2, cpus().length),
};

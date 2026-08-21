import type { Environment } from "./environment.js";
import type { ModelPort } from "./model.js";
import type { Task } from "./task.js";
import type { Transcript } from "./transcript.js";

export type TrialBudget = {
  remainingUsd(): number;
  remainingTokens(): number;
  remainingMs(): number;
  charge(usage: { tokens: number; usd: number }): void;
};

export type TrialContext<E extends Environment = Environment> = {
  readonly task: Task;
  readonly env: E;
  readonly model: ModelPort;
  readonly transcript: Transcript;
  readonly signal: AbortSignal;
  readonly budget: TrialBudget;
};

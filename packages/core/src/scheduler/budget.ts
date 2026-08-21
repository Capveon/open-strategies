import { BudgetExceededError, type Usage } from "../model.js";
import type { HarnessLimits } from "../experiment.js";
import type { TrialBudget } from "../context.js";

export class SharedBudget implements TrialBudget {
  private usd: number;
  private tokens: number;
  private readonly deadline: number;

  constructor(limits: HarnessLimits, startedAt: number) {
    this.usd = limits.maxUsd;
    this.tokens = limits.maxTokens;
    this.deadline = startedAt + limits.maxWallMs;
  }

  remainingUsd(): number {
    return this.usd;
  }

  remainingTokens(): number {
    return this.tokens;
  }

  remainingMs(): number {
    return this.deadline - Date.now();
  }

  charge(usage: { tokens: number; usd: number }): void {
    this.tokens -= usage.tokens;
    this.usd -= usage.usd;
    if (this.tokens < 0) throw new BudgetExceededError("tokens");
    if (this.usd < 0) throw new BudgetExceededError("usd");
    if (this.remainingMs() < 0) throw new BudgetExceededError("ms");
  }

  snapshot(): Usage {
    return { inputTokens: 0, outputTokens: 0 };
  }
}

export function emptyUsage(): Usage {
  return { inputTokens: 0, outputTokens: 0 };
}

export function addUsage(a: Usage, b: Usage | undefined): Usage {
  if (!b) return a;
  const cost =
    a.costUsd !== undefined || b.costUsd !== undefined
      ? (a.costUsd ?? 0) + (b.costUsd ?? 0)
      : undefined;
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    ...(cost !== undefined ? { costUsd: cost } : {}),
  };
}

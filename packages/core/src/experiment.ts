import type { Environment } from "./environment.js";
import type { EnvironmentFactory } from "./environment.js";
import type { Grader } from "./grader.js";
import type { ModelPort } from "./model.js";
import type { PairwiseJudge } from "./graders/pairwise.js";
import type { Strategy } from "./strategy.js";
import type { Task } from "./task.js";

export type HarnessLimits = {
  readonly maxUsd: number;
  readonly maxTokens: number;
  readonly maxWallMs: number;
  readonly maxTurns: number;
};

export const DEFAULT_LIMITS: HarnessLimits = {
  maxUsd: Number.POSITIVE_INFINITY,
  maxTokens: Number.POSITIVE_INFINITY,
  maxWallMs: Number.POSITIVE_INFINITY,
  maxTurns: 32,
};

export type Arm<E extends Environment = Environment> = {
  readonly strategy: Strategy<E>;
  readonly env?: EnvironmentFactory<E>;
  readonly model?: ModelPort;
};

/** Stable arm key. Same strategy + different env or model is a distinct arm. */
export function armId<E extends Environment>(arm: Arm<E>): string {
  const parts = [arm.strategy.id];
  if (arm.env) parts.push(arm.env.id);
  if (arm.model) parts.push(arm.model.id);
  return parts.join("/");
}

export type Suite = {
  readonly id: string;
  readonly kind?: "capability" | "regression";
  readonly tasks: readonly Task[];
};

export type Experiment<E extends Environment = Environment> = {
  readonly name: string;
  readonly tasks: readonly Task[];
  readonly arms: readonly Arm<E>[];
  readonly env: EnvironmentFactory<E>;
  readonly graders: readonly Grader<E>[];
  readonly epochs: number;
  readonly model: ModelPort;
  readonly limits?: Partial<HarnessLimits>;
  readonly factorial?: boolean;
  readonly pairwise?: readonly PairwiseJudge[];
  readonly suite?: Suite;
};

export function validateExperiment<E extends Environment>(exp: Experiment<E>): void {
  if (exp.name.trim() === "") throw new Error("experiment.name is required");
  if (exp.tasks.length === 0) throw new Error("experiment.tasks must be non-empty");
  if (exp.arms.length === 0) throw new Error("experiment.arms must be non-empty");
  if (!Number.isInteger(exp.epochs) || exp.epochs < 1) {
    throw new Error("experiment.epochs must be an integer >= 1");
  }
  const ids = new Set<string>();
  for (const t of exp.tasks) {
    if (ids.has(t.id)) throw new Error(`duplicate task id: ${t.id}`);
    ids.add(t.id);
  }
  const armIds = new Set<string>();
  for (const arm of exp.arms) {
    const id = armId(arm);
    if (armIds.has(id)) throw new Error(`duplicate arm id: ${id}`);
    armIds.add(id);
  }
  const envOverride = exp.arms.some((a) => a.env !== undefined);
  const modelOverride = exp.arms.some((a) => a.model !== undefined);
  if (envOverride && modelOverride && exp.factorial !== true) {
    throw new Error("set factorial: true to vary both environment and model in one experiment");
  }
}

export function heldConstant<E extends Environment>(exp: Experiment<E>): Record<string, unknown> {
  const envOverride = exp.arms.some((a) => a.env !== undefined);
  const modelOverride = exp.arms.some((a) => a.model !== undefined);
  const limits = { ...DEFAULT_LIMITS, ...exp.limits };
  return {
    tasks: exp.tasks.map((t) => t.id),
    epochs: exp.epochs,
    env: envOverride ? "per-arm" : exp.env.id,
    model: modelOverride ? "per-arm" : exp.model.id,
    graders: exp.graders.map((g) => g.id),
    limits: {
      maxUsd: finiteOrInf(limits.maxUsd),
      maxTokens: finiteOrInf(limits.maxTokens),
      maxWallMs: finiteOrInf(limits.maxWallMs),
      maxTurns: limits.maxTurns,
    },
  };
}

function finiteOrInf(n: number): number | "inf" {
  return Number.isFinite(n) ? n : "inf";
}

# Primitives

## Task

```ts
type Task = { id: string; input: Json; target?: Json; metadata?: Record<string, Json> };
```

JSON on disk is that shape. No persona, surface, or corpus fields.

## Environment

Abstract class. `id` plus `dispose()`. Subclasses hold domain state. `EnvironmentFactory.create(task)` must return a world that does not share mutable state with other trials.

Outcome is env state after `execute`. Graders read it. The strategy must not see grader objects.

## Strategy

```ts
abstract class Strategy<E extends Environment> {
  abstract readonly id: string;
  describe(): Record<string, unknown>;
  protected setup(ctx): Promise<void>;
  abstract execute(ctx): Promise<void>;
  protected teardown(ctx): Promise<void>;
  runTrial(ctx): Promise<void>; // do not override
}
```

Constructor args are how you A/B a prompt, a tool allowlist, or a model wrapper. `describe()` is hashed into the trial id.

## Grader

```ts
abstract class Grader<E extends Environment> {
  abstract readonly id: string;
  abstract readonly kind: "deterministic" | "model" | "human";
  readonly required: boolean;
  abstract grade(input: { task, env, transcript }): Promise<Grade>;
}
```

`Grade` is `{ id, pass, score?, detail }`. Binary first. Partial credit is extra graders.

Built in: `RegexGrader`, `EqualsGrader`, `FnGrader`, `PointwiseRubricJudge`, `PairwiseBlindJudge`.

`FnGrader` wraps an existing pass/fail function. `required` defaults to true. Domain helpers stay in your repo; the library does not name them.

`BudgetedModel` wraps a `ModelPort` and throws `BudgetExceededError` once spent `costUsd` reaches a cap. Share one instance for a global fuse. Per-trial caps still live on `Experiment.limits`.

A required deterministic fail skips model graders.

## Experiment

```ts
type Experiment<E> = {
  name: string;
  tasks: Task[];
  arms: { strategy: Strategy<E>; env?: EnvironmentFactory<E>; model?: ModelPort }[];
  env: EnvironmentFactory<E>;
  graders: Grader<E>[];
  epochs: number;
  model: ModelPort;
  limits?: Partial<HarnessLimits>;
  factorial?: boolean;
  pairwise?: PairwiseJudge[];
};
```

Varying both env and model in one experiment requires `factorial: true`.

The same `Strategy` instance may appear on multiple arms when `env` or `model` differs. Arm identity is `strategy.id` plus those overrides (`armId`). Reports group by that key.

`TrialContext` gives `task`, `env`, `model`, `transcript`, `signal`, `budget`.

import type { Environment } from "../environment.js";
import {
  DEFAULT_LIMITS,
  heldConstant,
  validateExperiment,
  type Experiment,
  type HarnessLimits,
} from "../experiment.js";
import { scoreOf, type Grade } from "../grader.js";
import { sha256 } from "../hash.js";
import { BudgetExceededError } from "../model.js";
import { Transcript } from "../transcript.js";
import { FileCache, MemoryCache, type CacheStore } from "./cache.js";
import { SharedBudget, addUsage, emptyUsage } from "./budget.js";
import { AdaptivePool, Pool } from "./pool.js";
import { JsonlLog } from "./resume.js";
import { DEFAULT_CONCURRENCY, LIBRARY_VERSION, type Concurrency, type Job, type TrialRecord, type TrialStatus } from "./types.js";
import { wrapModel } from "./wrap-model.js";
import type { PairwiseVerdict } from "../graders/pairwise.js";

export type RunOptions = {
  readonly concurrency?: Partial<Concurrency>;
  readonly resume?: string;
  readonly cache?: string | CacheStore | false;
  readonly score?: boolean;
  readonly signal?: AbortSignal;
};

export type PairwiseRecord = {
  readonly judgeId: string;
  readonly taskId: string;
  readonly epoch: number;
  readonly a: string;
  readonly b: string;
  readonly verdict: PairwiseVerdict;
};

export type ExperimentLog = {
  readonly name: string;
  readonly library: string;
  readonly held: Record<string, unknown>;
  readonly trials: readonly TrialRecord[];
  readonly pairwise: readonly PairwiseRecord[];
  readonly startedAt: number;
  readonly endedAt: number;
};

export async function run<E extends Environment>(
  experiment: Experiment<E>,
  options: RunOptions = {},
): Promise<ExperimentLog> {
  validateExperiment(experiment);
  const limits: HarnessLimits = { ...DEFAULT_LIMITS, ...experiment.limits };
  const conc: Concurrency = { ...DEFAULT_CONCURRENCY, ...options.concurrency };
  const startedAt = Date.now();
  const controller = new AbortController();
  if (options.signal) {
    if (options.signal.aborted) controller.abort();
    else options.signal.addEventListener("abort", () => controller.abort(), { once: true });
  }
  if (Number.isFinite(limits.maxWallMs)) {
    const t = setTimeout(() => controller.abort(), limits.maxWallMs);
    controller.signal.addEventListener("abort", () => clearTimeout(t), { once: true });
  }

  const sandbox = new Pool(conc.sandbox);
  const cpu = new Pool(conc.cpu);
  const judgePool = new AdaptivePool(4, Math.min(8, conc.judge), conc.judge);
  const modelPool = new AdaptivePool(4, Math.min(16, conc.model), conc.model);

  const cache: CacheStore | undefined =
    options.cache === false
      ? undefined
      : typeof options.cache === "object"
        ? options.cache
        : options.cache
          ? new FileCache(options.cache)
          : new MemoryCache();

  const log = options.resume ? new JsonlLog(options.resume) : undefined;
  const done = log ? await log.load() : new Map<string, TrialRecord>();
  const budget = new SharedBudget(limits, startedAt);

  const jobs = planJobs(experiment);
  const taskById = new Map(experiment.tasks.map((t) => [t.id, t]));

  const pending: Promise<TrialRecord>[] = [];
  for (const job of jobs) {
    const arm = experiment.arms[job.armIndex];
    if (!arm) throw new Error(`missing arm ${job.armIndex}`);
    const envFactory = arm.env ?? experiment.env;
    const id = trialId({
      experiment: experiment.name,
      strategyId: arm.strategy.id,
      describe: arm.strategy.describe(),
      envId: envFactory.id,
      taskId: job.taskId,
      epoch: job.epoch,
    });
    const cached = done.get(id);
    if (cached) continue;
    pending.push(
      sandbox.run(() =>
        runJob({
          id,
          experiment,
          job,
          limits,
          budget,
          cache,
          modelPool,
          judgePool,
          cpu,
          signal: controller.signal,
          score: options.score !== false,
          task: taskById.get(job.taskId)!,
        }),
      ),
    );
  }

  const fresh: TrialRecord[] = [];
  const settled = await Promise.allSettled(pending);
  for (const item of settled) {
    if (item.status === "fulfilled") {
      fresh.push(item.value);
      if (log) await log.append(item.value);
    } else {
      const rec: TrialRecord = {
        id: `error-${sha256(String(item.reason))}`,
        experiment: experiment.name,
        strategyId: "unknown",
        envId: experiment.env.id,
        modelId: experiment.model.id,
        taskId: "unknown",
        epoch: 0,
        status: "error",
        grades: [],
        transcript: [{ type: "error", message: String(item.reason) }],
        usage: emptyUsage(),
        latencyMs: 0,
        error: String(item.reason),
      };
      fresh.push(rec);
      if (log) await log.append(rec);
    }
  }

  const trials = [...done.values(), ...fresh];
  const pairwise =
    options.score !== false && experiment.pairwise && experiment.pairwise.length > 0
      ? await runPairwise(experiment, trials, judgePool, controller.signal)
      : [];

  return {
    name: experiment.name,
    library: LIBRARY_VERSION,
    held: heldConstant(experiment),
    trials,
    pairwise,
    startedAt,
    endedAt: Date.now(),
  };
}

function planJobs<E extends Environment>(experiment: Experiment<E>): Job[] {
  const jobs: Job[] = [];
  for (const task of experiment.tasks) {
    for (let epoch = 0; epoch < experiment.epochs; epoch++) {
      for (let armIndex = 0; armIndex < experiment.arms.length; armIndex++) {
        const arm = experiment.arms[armIndex]!;
        jobs.push({
          armIndex,
          strategyId: arm.strategy.id,
          taskId: task.id,
          epoch,
        });
      }
    }
  }
  return jobs;
}

function trialId(parts: {
  experiment: string;
  strategyId: string;
  describe: Record<string, unknown>;
  envId: string;
  taskId: string;
  epoch: number;
}): string {
  return sha256({ v: LIBRARY_VERSION, ...parts });
}

async function runJob<E extends Environment>(args: {
  id: string;
  experiment: Experiment<E>;
  job: Job;
  limits: HarnessLimits;
  budget: SharedBudget;
  cache: CacheStore | undefined;
  modelPool: AdaptivePool;
  judgePool: AdaptivePool;
  cpu: Pool;
  signal: AbortSignal;
  score: boolean;
  task: Experiment<E>["tasks"][number];
}): Promise<TrialRecord> {
  const arm = args.experiment.arms[args.job.armIndex]!;
  const envFactory = arm.env ?? args.experiment.env;
  const innerModel = arm.model ?? args.experiment.model;
  const t0 = Date.now();
  let status: TrialStatus = "ok";
  let error: string | undefined;
  const transcript = new Transcript();
  let usage = emptyUsage();
  const env = await envFactory.create(args.task);
  try {
    if (args.signal.aborted) throw new Error("aborted");
    const wrapped = wrapModel({
      inner: innerModel,
      pool: args.modelPool,
      budget: args.budget,
      signal: args.signal,
      ...(args.cache ? { cache: args.cache } : {}),
    });
    const ctx = {
      task: args.task,
      env,
      model: wrapped.model,
      transcript,
      signal: args.signal,
      budget: args.budget,
    };
    await arm.strategy.runTrial(ctx);
    usage = addUsage(usage, wrapped.usage());
  } catch (err) {
    status = statusOf(err);
    error = err instanceof Error ? err.message : String(err);
    transcript.record({ type: "error", message: error });
  }

  let grades: Grade[] = [];
  if (args.score) {
    try {
      grades = await gradeTrial({
        experiment: args.experiment,
        env,
        transcript,
        task: args.task,
        cpu: args.cpu,
        judgePool: args.judgePool,
        signal: args.signal,
      });
    } catch (err) {
      status = status === "ok" ? "error" : status;
      error = err instanceof Error ? err.message : String(err);
    }
  }

  await env.dispose();
  const rec: TrialRecord = {
    id: args.id,
    experiment: args.experiment.name,
    strategyId: arm.strategy.id,
    envId: envFactory.id,
    modelId: innerModel.id,
    taskId: args.job.taskId,
    epoch: args.job.epoch,
    status,
    grades,
    transcript: transcript.events,
    usage,
    latencyMs: Date.now() - t0,
    ...(error !== undefined ? { error } : {}),
  };
  return rec;
}

async function gradeTrial<E extends Environment>(args: {
  experiment: Experiment<E>;
  env: E;
  transcript: Transcript;
  task: Experiment<E>["tasks"][number];
  cpu: Pool;
  judgePool: AdaptivePool;
  signal: AbortSignal;
}): Promise<Grade[]> {
  const input = { task: args.task, env: args.env, transcript: args.transcript };
  const det = args.experiment.graders.filter((g) => g.kind !== "model");
  const modelG = args.experiment.graders.filter((g) => g.kind === "model");
  const detGrades = await Promise.all(det.map((g) => args.cpu.run(() => g.grade(input))));
  const requiredFail = detGrades.some((g, i) => det[i]?.required && !g.pass);
  if (requiredFail) return detGrades;
  const modelGrades = await Promise.all(
    modelG.map((g) =>
      args.judgePool.run(async () => {
        if (args.signal.aborted) throw new Error("aborted");
        try {
          const grade = await g.grade(input);
          args.judgePool.onSuccess();
          return grade;
        } catch (err) {
          args.judgePool.onRateLimit();
          throw err;
        }
      }),
    ),
  );
  return [...detGrades, ...modelGrades];
}

async function runPairwise<E extends Environment>(
  experiment: Experiment<E>,
  trials: readonly TrialRecord[],
  pool: AdaptivePool,
  signal: AbortSignal,
): Promise<PairwiseRecord[]> {
  const judges = experiment.pairwise ?? [];
  const out: PairwiseRecord[] = [];
  const byKey = new Map<string, TrialRecord[]>();
  for (const t of trials) {
    const key = `${t.taskId}:${t.epoch}`;
    const list = byKey.get(key) ?? [];
    list.push(t);
    byKey.set(key, list);
  }
  const work: Promise<PairwiseRecord>[] = [];
  for (const judge of judges) {
    for (const [, group] of byKey) {
      for (let i = 0; i < group.length; i++) {
        for (let j = i + 1; j < group.length; j++) {
          const a = group[i]!;
          const b = group[j]!;
          if (a.strategyId === b.strategyId) continue;
          work.push(
            pool.run(async () => {
              if (signal.aborted) throw new Error("aborted");
              const verdict = await judge.compare(a, b);
              pool.onSuccess();
              return {
                judgeId: judge.id,
                taskId: a.taskId,
                epoch: a.epoch,
                a: a.strategyId,
                b: b.strategyId,
                verdict,
              };
            }),
          );
        }
      }
    }
  }
  const settled = await Promise.allSettled(work);
  for (const s of settled) {
    if (s.status === "fulfilled") out.push(s.value);
  }
  return out;
}

function statusOf(err: unknown): TrialStatus {
  if (err instanceof BudgetExceededError) return err.message.includes("ms") ? "timeout" : "error";
  if (err instanceof Error && err.message === "aborted") return "aborted";
  return "error";
}

export function passed(record: TrialRecord): boolean {
  if (record.status !== "ok") return false;
  if (record.grades.length === 0) return false;
  return record.grades.every((g) => g.pass);
}

export function trialScore(record: TrialRecord): number {
  if (record.status !== "ok" || record.grades.length === 0) return 0;
  let s = 0;
  for (const g of record.grades) s += scoreOf(g);
  return s / record.grades.length;
}

import { passed, trialScore, type ExperimentLog, type TrialRecord } from "@open-strategies/core";
import {
  mcnemar,
  pairedPermutation,
  passAtK,
  passHatK,
  sampleSize,
  verdictOf,
  wilson,
  type Interval,
  type Verdict,
} from "./inference.js";

export type ArmSummary = {
  readonly id: string;
  readonly n: number;
  readonly passRate: number;
  readonly passCi: Interval;
  readonly passAtK: number;
  readonly passHatK: number;
  readonly meanScore: number;
  readonly meanLatencyMs: number;
  readonly tokens: number;
  readonly costUsd: number;
  readonly errors: number;
};

export type PairComparison = {
  readonly a: string;
  readonly b: string;
  readonly diff: number;
  readonly ci: Interval;
  readonly p: number;
  readonly mcnemarP: number | undefined;
  readonly verdict: Verdict;
  readonly winner: "a" | "b" | null;
  readonly unpairedDropped: number;
};

export type Report = {
  readonly name: string;
  readonly held: Record<string, unknown>;
  readonly wallMs: number;
  readonly arms: readonly ArmSummary[];
  readonly comparisons: readonly PairComparison[];
  readonly brokenTasks: readonly string[];
  readonly note: string;
};

export function report(log: ExperimentLog, opts: { readonly mde?: number; readonly seed?: number } = {}): Report {
  const byArm = group(log.trials, (t) => t.strategyId);
  const arms = [...byArm.entries()].map(([id, trials]) => summarize(id, trials, epochsOf(log)));
  const comparisons: PairComparison[] = [];
  for (let i = 0; i < arms.length; i++) {
    for (let j = i + 1; j < arms.length; j++) {
      comparisons.push(compareArms(arms[i]!.id, arms[j]!.id, log, opts));
    }
  }
  const brokenTasks = findBroken(log);
  return {
    name: log.name,
    held: log.held,
    wallMs: log.endedAt - log.startedAt,
    arms,
    comparisons,
    brokenTasks,
    note: "Do not ship on a naked percentage. Read the CI and transcripts.",
  };
}

function epochsOf(log: ExperimentLog): number {
  let m = 1;
  for (const t of log.trials) if (t.epoch + 1 > m) m = t.epoch + 1;
  return m;
}

function summarize(id: string, trials: readonly TrialRecord[], k: number): ArmSummary {
  const ok = trials.filter(passed).length;
  const w = wilson(ok, trials.length);
  const byTask = group(trials, (t) => t.taskId);
  const flags: boolean[][] = [];
  for (const [, ts] of byTask) {
    const ordered = [...ts].sort((a, b) => a.epoch - b.epoch);
    flags.push(ordered.map(passed));
  }
  let tokens = 0;
  let cost = 0;
  let latency = 0;
  let score = 0;
  let errors = 0;
  for (const t of trials) {
    tokens += t.usage.inputTokens + t.usage.outputTokens;
    cost += t.usage.costUsd ?? 0;
    latency += t.latencyMs;
    score += trialScore(t);
    if (t.status !== "ok") errors += 1;
  }
  const n = trials.length;
  return {
    id,
    n,
    passRate: w.p,
    passCi: { lo: w.lo, hi: w.hi },
    passAtK: passAtK(flags),
    passHatK: passHatK(flags),
    meanScore: n === 0 ? 0 : score / n,
    meanLatencyMs: n === 0 ? 0 : latency / n,
    tokens,
    costUsd: cost,
    errors,
  };
}

function compareArms(
  aId: string,
  bId: string,
  log: ExperimentLog,
  opts: { readonly mde?: number; readonly seed?: number },
): PairComparison {
  const a = log.trials.filter((t) => t.strategyId === aId);
  const b = log.trials.filter((t) => t.strategyId === bId);
  const aMap = new Map(a.map((t) => [`${t.taskId}:${t.epoch}`, t]));
  const diffs: number[] = [];
  let bPassAFail = 0;
  let aPassBFail = 0;
  let unpaired = 0;
  for (const tb of b) {
    const ta = aMap.get(`${tb.taskId}:${tb.epoch}`);
    if (!ta) {
      unpaired += 1;
      continue;
    }
    diffs.push(trialScore(tb) - trialScore(ta));
    const pa = passed(ta);
    const pb = passed(tb);
    if (pa && !pb) aPassBFail += 1;
    if (!pa && pb) bPassAFail += 1;
  }
  const perm = pairedPermutation(diffs, { seed: opts.seed ?? 1 });
  const disc = aPassBFail + bPassAFail;
  const mc = disc > 0 ? mcnemar(aPassBFail, bPassAFail) : undefined;
  const { winner, verdict } = verdictOf({
    diff: perm.diff,
    ci: perm.ci,
    p: perm.p,
    ...(opts.mde !== undefined ? { mde: opts.mde } : {}),
  });
  return {
    a: aId,
    b: bId,
    diff: perm.diff,
    ci: perm.ci,
    p: perm.p,
    mcnemarP: mc,
    verdict,
    winner,
    unpairedDropped: unpaired,
  };
}

function findBroken(log: ExperimentLog): string[] {
  const byTask = group(log.trials, (t) => t.taskId);
  const out: string[] = [];
  for (const [id, trials] of byTask) {
    if (trials.length >= 3 && trials.every((t) => !passed(t))) out.push(id);
  }
  return out;
}

function group<T>(xs: readonly T[], key: (x: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const x of xs) {
    const k = key(x);
    const list = m.get(k);
    if (list) list.push(x);
    else m.set(k, [x]);
  }
  return m;
}

export function formatReport(r: Report): string {
  const lines: string[] = [];
  lines.push(`# ${r.name}`);
  lines.push("");
  lines.push(`Wall clock: ${r.wallMs}ms`);
  lines.push("");
  lines.push("## Held constant");
  lines.push("```");
  lines.push(JSON.stringify(r.held, null, 2));
  lines.push("```");
  lines.push("");
  lines.push("## Arms");
  for (const a of r.arms) {
    lines.push(
      `- ${a.id}: pass ${pct(a.passRate)} [${pct(a.passCi.lo)}, ${pct(a.passCi.hi)}]  pass@k ${pct(a.passAtK)}  pass^k ${pct(a.passHatK)}  score ${a.meanScore.toFixed(3)}  ${a.meanLatencyMs.toFixed(0)}ms  $${a.costUsd.toFixed(4)}  errors ${a.errors}`,
    );
  }
  lines.push("");
  lines.push("## Comparisons");
  if (r.comparisons.length === 0) lines.push("Single arm. Nothing to compare.");
  for (const c of r.comparisons) {
    const who =
      c.verdict === "win" && c.winner === "b"
        ? `${c.b} wins`
        : c.verdict === "win" && c.winner === "a"
          ? `${c.a} wins`
          : c.verdict;
    lines.push(
      `- ${c.a} vs ${c.b}: ${who}  delta ${c.diff.toFixed(3)}  CI [${c.ci.lo.toFixed(3)}, ${c.ci.hi.toFixed(3)}]  p=${c.p.toFixed(4)}${c.mcnemarP !== undefined ? `  McNemar p=${c.mcnemarP.toFixed(4)}` : ""}${c.unpairedDropped ? `  unpaired dropped ${c.unpairedDropped}` : ""}`,
    );
  }
  if (r.brokenTasks.length > 0) {
    lines.push("");
    lines.push("## Possibly broken tasks");
    lines.push("0% across every trial. Check the spec and graders before blaming the model.");
    for (const id of r.brokenTasks) lines.push(`- ${id}`);
  }
  lines.push("");
  lines.push(r.note);
  return lines.join("\n");
}

function pct(x: number): string {
  return `${(x * 100).toFixed(1)}%`;
}

export { sampleSize };

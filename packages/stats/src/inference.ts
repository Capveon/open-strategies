const Z95 = 1.959963984540054;

export type Interval = {
  readonly lo: number;
  readonly hi: number;
};

export function wilson(successes: number, n: number, z = Z95): Interval & { readonly p: number } {
  if (n <= 0) return { p: 0, lo: 0, hi: 1 };
  const p = successes / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const center = p + z2 / (2 * n);
  const margin = z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n);
  return { p, lo: clamp01((center - margin) / denom), hi: clamp01((center + margin) / denom) };
}

function clamp01(x: number): number {
  if (x < 0) return 0;
  if (x > 1) return 1;
  return x;
}

/** Two-sided exact McNemar on discordant pairs. b = A pass B fail, c = A fail B pass. */
export function mcnemar(b: number, c: number): number {
  const n = b + c;
  if (n === 0) return 1;
  const k = Math.min(b, c);
  let tail = 0;
  for (let i = 0; i <= k; i++) tail += binom(n, i);
  const p = Math.min(1, 2 * tail / 2 ** n);
  return p;
}

function binom(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  k = Math.min(k, n - k);
  let nCk = 1;
  for (let i = 1; i <= k; i++) nCk = (nCk * (n - k + i)) / i;
  return nCk;
}

export function mean(xs: readonly number[]): number {
  if (xs.length === 0) return 0;
  let s = 0;
  for (const x of xs) s += x;
  return s / xs.length;
}

export type PermutationResult = {
  readonly diff: number;
  readonly p: number;
  readonly ci: Interval;
};

/**
 * Paired inference on per-item differences (B minus A).
 * p from a sign-flip permutation. CI from a percentile bootstrap.
 */
export function pairedPermutation(
  diffs: readonly number[],
  opts: { readonly n?: number; readonly seed?: number; readonly level?: number } = {},
): PermutationResult {
  const nRes = opts.n ?? 10_000;
  const level = opts.level ?? 0.95;
  const observed = mean(diffs);
  const rng = mulberry32(opts.seed ?? 0);
  let extreme = 0;
  for (let i = 0; i < nRes; i++) {
    let s = 0;
    for (const d of diffs) s += rng() < 0.5 ? d : -d;
    const m = diffs.length === 0 ? 0 : s / diffs.length;
    if (Math.abs(m) >= Math.abs(observed)) extreme += 1;
  }
  const boot = bootstrapMean(diffs, nRes, rng, level);
  return { diff: observed, p: (extreme + 1) / (nRes + 1), ci: boot };
}

function bootstrapMean(
  xs: readonly number[],
  nRes: number,
  rng: () => number,
  level: number,
): Interval {
  if (xs.length === 0) return { lo: 0, hi: 0 };
  const samples: number[] = [];
  for (let i = 0; i < nRes; i++) {
    let s = 0;
    for (let j = 0; j < xs.length; j++) {
      s += xs[Math.floor(rng() * xs.length)]!;
    }
    samples.push(s / xs.length);
  }
  samples.sort((a, b) => a - b);
  const alpha = (1 - level) / 2;
  const lo = samples[Math.floor(alpha * samples.length)] ?? samples[0]!;
  const hi = samples[Math.min(samples.length - 1, Math.ceil((1 - alpha) * samples.length) - 1)] ?? samples[samples.length - 1]!;
  return { lo, hi };
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Unbiased pass@k when k equals the number of trials per task (epochs). */
export function passAtK(taskPasses: readonly boolean[][]): number {
  if (taskPasses.length === 0) return 0;
  let ok = 0;
  for (const trials of taskPasses) {
    if (trials.some(Boolean)) ok += 1;
  }
  return ok / taskPasses.length;
}

/** Probability that every trial of a task passed. */
export function passHatK(taskPasses: readonly boolean[][]): number {
  if (taskPasses.length === 0) return 0;
  let ok = 0;
  for (const trials of taskPasses) {
    if (trials.length > 0 && trials.every(Boolean)) ok += 1;
  }
  return ok / taskPasses.length;
}

export function cohenKappa(a: readonly boolean[], b: readonly boolean[]): number {
  const n = Math.min(a.length, b.length);
  if (n === 0) return 0;
  let agree = 0;
  let aTrue = 0;
  let bTrue = 0;
  for (let i = 0; i < n; i++) {
    if (a[i]) aTrue += 1;
    if (b[i]) bTrue += 1;
    if (a[i] === b[i]) agree += 1;
  }
  const po = agree / n;
  const pe = (aTrue / n) * (bTrue / n) + (1 - aTrue / n) * (1 - bTrue / n);
  if (pe === 1) return 1;
  return (po - pe) / (1 - pe);
}

/** Benjamini-Hochberg. Returns which p-values are significant at q. */
export function benjaminiHochberg(pvalues: readonly number[], q = 0.05): boolean[] {
  const n = pvalues.length;
  const order = pvalues.map((p, i) => ({ p, i })).sort((x, y) => x.p - y.p);
  const reject = Array.from({ length: n }, () => false);
  let maxK = -1;
  for (let k = 0; k < n; k++) {
    if (order[k]!.p <= ((k + 1) / n) * q) maxK = k;
  }
  for (let k = 0; k <= maxK; k++) reject[order[k]!.i] = true;
  return reject;
}

/**
 * Approximate paired sample size for a binary MDE at given power.
 * Conservative: uses unpaired formula / 2 as a lower bound note in the return.
 */
export function sampleSize(opts: {
  readonly mde: number;
  readonly baseline: number;
  readonly alpha?: number;
  readonly power?: number;
}): { readonly n: number; readonly note: string } {
  const zA = zFor((opts.alpha ?? 0.05) / 2);
  const zB = zFor(1 - (opts.power ?? 0.8));
  const p = opts.baseline;
  const d = opts.mde;
  if (d <= 0) throw new Error("mde must be > 0");
  const nUnpaired = (2 * (zA + zB) ** 2 * p * (1 - p)) / d ** 2;
  const n = Math.ceil(nUnpaired / 2);
  return {
    n: Math.max(4, n),
    note: "paired approximation; run more if items are clustered",
  };
}

function zFor(p: number): number {
  // Acklam inverse-normal approximation, good enough for planning.
  const a = [
    -3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.383577509590705e2,
    -3.066479806614716e1, 2.506628277459239,
  ];
  const b = [
    -5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1,
    -1.328068155288572e1,
  ];
  const c = [
    -7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734,
    4.374664141464968, 2.938163982698783,
  ];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const plow = 0.02425;
  const phigh = 1 - plow;
  let q: number;
  let r: number;
  if (p < plow) {
    q = Math.sqrt(-2 * Math.log(p));
    return (
      (((((c[0]! * q + c[1]!) * q + c[2]!) * q + c[3]!) * q + c[4]!) * q + c[5]!) /
      ((((d[0]! * q + d[1]!) * q + d[2]!) * q + d[3]!) * q + 1)
    );
  }
  if (p <= phigh) {
    q = p - 0.5;
    r = q * q;
    return (
      ((((((a[0]! * r + a[1]!) * r + a[2]!) * r + a[3]!) * r + a[4]!) * r + a[5]!) * q) /
      (((((b[0]! * r + b[1]!) * r + b[2]!) * r + b[3]!) * r + b[4]!) * r + 1)
    );
  }
  q = Math.sqrt(-2 * Math.log(1 - p));
  return -(
    (((((c[0]! * q + c[1]!) * q + c[2]!) * q + c[3]!) * q + c[4]!) * q + c[5]!) /
    ((((d[0]! * q + d[1]!) * q + d[2]!) * q + d[3]!) * q + 1)
  );
}

export type Verdict = "win" | "tie" | "underpowered" | "inconclusive";

export function verdictOf(opts: {
  readonly diff: number;
  readonly ci: Interval;
  readonly p: number;
  readonly mde?: number;
  readonly alpha?: number;
}): { readonly winner: "a" | "b" | null; readonly verdict: Verdict } {
  const alpha = opts.alpha ?? 0.05;
  const crosses = opts.ci.lo <= 0 && opts.ci.hi >= 0;
  if (opts.mde !== undefined && Math.abs(opts.ci.hi - opts.ci.lo) > 2 * opts.mde && crosses) {
    return { winner: null, verdict: "underpowered" };
  }
  if (opts.p >= alpha || crosses) return { winner: null, verdict: "inconclusive" };
  if (opts.diff > 0) return { winner: "b", verdict: "win" };
  if (opts.diff < 0) return { winner: "a", verdict: "win" };
  return { winner: null, verdict: "tie" };
}

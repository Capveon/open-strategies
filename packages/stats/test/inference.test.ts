import { describe, expect, it } from "vitest";
import {
  benjaminiHochberg,
  cohenKappa,
  mcnemar,
  pairedPermutation,
  passAtK,
  passHatK,
  sampleSize,
  verdictOf,
  wilson,
} from "../src/index.js";

describe("inference", () => {
  it("wilson contains the point estimate", () => {
    const w = wilson(8, 10);
    expect(w.p).toBeCloseTo(0.8);
    expect(w.lo).toBeLessThan(w.p);
    expect(w.hi).toBeGreaterThan(w.p);
  });

  it("mcnemar is 1 when discordant pairs are equal", () => {
    expect(mcnemar(5, 5)).toBe(1);
    expect(mcnemar(10, 0)).toBeLessThan(0.01);
  });

  it("permutation finds a difference and a self-tie", () => {
    const better = pairedPermutation([1, 1, 1, 1, 1, 1, 1, 1], { n: 2000, seed: 1 });
    expect(better.p).toBeLessThan(0.05);
    expect(better.diff).toBe(1);
    expect(better.ci.lo).toBeGreaterThan(0);
    const same = pairedPermutation([0, 0, 0, 0, 0, 0], { n: 1000, seed: 1 });
    expect(same.p).toBeGreaterThan(0.2);
    expect(same.diff).toBe(0);
  });

  it("pass@k vs pass^k", () => {
    const tasks = [
      [true, false, false],
      [true, true, true],
      [false, false, false],
    ];
    expect(passAtK(tasks)).toBeCloseTo(2 / 3);
    expect(passHatK(tasks)).toBeCloseTo(1 / 3);
  });

  it("kappa is 1 for identical labels", () => {
    const a = [true, false, true, false];
    expect(cohenKappa(a, a)).toBe(1);
    expect(cohenKappa(a, [false, true, false, true])).toBe(-1);
  });

  it("BH controls the expected false discoveries", () => {
    const reject = benjaminiHochberg([0.001, 0.8, 0.02, 0.9], 0.05);
    expect(reject[0]).toBe(true);
    expect(reject[1]).toBe(false);
  });

  it("sampleSize grows as MDE shrinks", () => {
    const coarse = sampleSize({ mde: 0.2, baseline: 0.5 });
    const fine = sampleSize({ mde: 0.05, baseline: 0.5 });
    expect(fine.n).toBeGreaterThan(coarse.n);
  });

  it("verdict is underpowered when the CI is huge", () => {
    const v = verdictOf({ diff: 0.01, ci: { lo: -0.4, hi: 0.4 }, p: 0.8, mde: 0.05 });
    expect(v.verdict).toBe("underpowered");
  });
});

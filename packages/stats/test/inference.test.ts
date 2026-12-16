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

  it("mcnemar matches exact values at small n", () => {
    expect(mcnemar(0, 0)).toBe(1);
    expect(mcnemar(10, 0)).toBeCloseTo(0.001953125, 15);
    expect(mcnemar(7, 3)).toBeCloseTo(0.34375, 14);
    expect(mcnemar(100, 60)).toBeCloseTo(0.0019537280340643426, 13);
  });

  it("mcnemar stays finite when discordant pairs reach 1024 or more", () => {
    expect(mcnemar(1100, 1000)).toBeCloseTo(0.030720707864242296, 12);
    expect(mcnemar(1500, 1400)).toBeCloseTo(0.06598734966518381, 12);
    const tiny = mcnemar(1500, 1000);
    expect(Number.isFinite(tiny)).toBe(true);
    expect(tiny / 1.3325871648376252e-23).toBeCloseTo(1, 8);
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

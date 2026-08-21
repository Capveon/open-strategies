export {
  wilson,
  mcnemar,
  mean,
  pairedPermutation,
  mulberry32,
  passAtK,
  passHatK,
  cohenKappa,
  benjaminiHochberg,
  sampleSize,
  verdictOf,
} from "./inference.js";
export type { Interval, PermutationResult, Verdict } from "./inference.js";
export { report, formatReport } from "./report.js";
export type { ArmSummary, PairComparison, Report } from "./report.js";

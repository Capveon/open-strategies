import type { ModelPort } from "../model.js";
import type { TrialRecord } from "../scheduler/types.js";
import { sha256 } from "../hash.js";
import { parseJudgeJson } from "./pointwise.js";

export type PairwiseVerdict = "a" | "b" | "tie";

export type PairwiseJudge = {
  readonly id: string;
  readonly contract: string;
  compare(a: TrialRecord, b: TrialRecord): Promise<PairwiseVerdict>;
};

export type PairwiseJudgeOpts = {
  readonly model: ModelPort;
  readonly rubric: string;
  readonly id?: string;
  readonly rubricVersion?: string;
};

/**
 * Blind A/B judge. Runs both orders. Records a win only if they agree.
 */
export class PairwiseBlindJudge implements PairwiseJudge {
  readonly id: string;
  readonly contract: string;
  private readonly model: ModelPort;
  private readonly rubric: string;

  constructor(opts: PairwiseJudgeOpts) {
    this.model = opts.model;
    this.rubric = opts.rubric;
    this.id = opts.id ?? "pairwise";
    this.contract = sha256({
      model: opts.model.id,
      rubric: opts.rubric,
      version: opts.rubricVersion ?? "1",
      mode: "swap-and-agree",
    });
  }

  async compare(left: TrialRecord, right: TrialRecord): Promise<PairwiseVerdict> {
    const ab = await this.once(left, right);
    const ba = await this.once(right, left);
    const abWinner = ab === "a" ? "a" : ab === "b" ? "b" : "tie";
    const baWinner = ba === "a" ? "b" : ba === "b" ? "a" : "tie";
    if (abWinner === "tie" || baWinner === "tie") return "tie";
    return abWinner === baWinner ? abWinner : "tie";
  }

  private async once(first: TrialRecord, second: TrialRecord): Promise<PairwiseVerdict> {
    const res = await this.model.generate({
      temperature: 0,
      messages: [
        {
          role: "system",
          content: [
            "You compare two unlabeled outputs A and B against a rubric.",
            "Reply with JSON only: {pass:boolean, unknown?:boolean, evidence:string, detail:string}.",
            "Set pass true if A is better, false if B is better.",
            "If equal or unknown, set unknown true.",
            "Do not infer which system produced which output.",
            "Do not reward length.",
            `Rubric:\n${this.rubric}`,
            `Contract: ${this.contract}`,
          ].join("\n"),
        },
        {
          role: "user",
          content: JSON.stringify({
            A: { task: first.taskId, transcript: first.transcript },
            B: { task: second.taskId, transcript: second.transcript },
          }),
        },
      ],
    });
    const parsed = parseJudgeJson(res.text);
    if (parsed.unknown === true) return "tie";
    return parsed.pass ? "a" : "b";
  }
}

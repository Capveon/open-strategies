import type { GradeInput } from "../grader.js";
import { Grader, type Grade } from "../grader.js";
import type { Environment } from "../environment.js";
import type { ModelPort } from "../model.js";
import { sha256 } from "../hash.js";

export type RubricJudgeOpts = {
  readonly model: ModelPort;
  readonly rubric: string;
  readonly id?: string;
  readonly rubricVersion?: string;
};

const SCHEMA = {
  type: "object",
  properties: {
    pass: { type: "boolean" },
    unknown: { type: "boolean" },
    evidence: { type: "string" },
    detail: { type: "string" },
  },
  required: ["pass", "evidence", "detail"],
} as const;

export class PointwiseRubricJudge<E extends Environment = Environment> extends Grader<E> {
  readonly id: string;
  readonly kind = "model" as const;
  readonly contract: string;
  private readonly model: ModelPort;
  private readonly rubric: string;

  constructor(opts: RubricJudgeOpts) {
    super();
    this.model = opts.model;
    this.rubric = opts.rubric;
    this.id = opts.id ?? "rubric";
    this.contract = sha256({
      model: opts.model.id,
      rubric: opts.rubric,
      version: opts.rubricVersion ?? "1",
      schema: SCHEMA,
    });
  }

  override async grade(input: GradeInput<E>): Promise<Grade> {
    const res = await this.model.generate({
      temperature: 0,
      messages: [
        {
          role: "system",
          content: [
            "You grade another system's output against a rubric.",
            "Reply with JSON only: {pass:boolean, unknown?:boolean, evidence:string, detail:string}.",
            "Do not reward length. Cite evidence from the transcript.",
            "If you cannot tell, set unknown true and pass false.",
            `Rubric:\n${this.rubric}`,
            `Contract: ${this.contract}`,
          ].join("\n"),
        },
        {
          role: "user",
          content: JSON.stringify({
            task: input.task,
            transcript: input.transcript.events,
          }),
        },
      ],
    });
    const parsed = parseJudgeJson(res.text);
    if (parsed.unknown === true) {
      return { id: this.id, pass: false, score: 0, detail: `unknown: ${parsed.detail}` };
    }
    return {
      id: this.id,
      pass: parsed.pass,
      score: parsed.pass ? 1 : 0,
      detail: `${parsed.detail} | ${parsed.evidence}`,
    };
  }
}

export function parseJudgeJson(text: string): {
  pass: boolean;
  unknown?: boolean;
  evidence: string;
  detail: string;
} {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < 0) throw new Error("judge did not return JSON");
  const obj = JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
  return {
    pass: Boolean(obj.pass),
    evidence: String(obj.evidence ?? ""),
    detail: String(obj.detail ?? ""),
    ...(obj.unknown === undefined ? {} : { unknown: Boolean(obj.unknown) }),
  };
}

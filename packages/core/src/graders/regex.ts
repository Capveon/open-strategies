import { Grader, type Grade, type GradeInput } from "../grader.js";
import type { Environment } from "../environment.js";

export class RegexGrader<E extends Environment = Environment> extends Grader<E> {
  readonly kind = "deterministic" as const;
  constructor(
    readonly id: string,
    private readonly pattern: RegExp,
    private readonly pick: (input: GradeInput<E>) => string = (i) => i.transcript.text(),
  ) {
    super();
  }

  override async grade(input: GradeInput<E>): Promise<Grade> {
    const text = this.pick(input);
    const pass = this.pattern.test(text);
    return { id: this.id, pass, detail: pass ? "matched" : `no match in: ${text.slice(0, 120)}` };
  }
}

export class EqualsGrader<E extends Environment = Environment> extends Grader<E> {
  readonly kind = "deterministic" as const;
  constructor(
    readonly id: string,
    private readonly pick: (input: GradeInput<E>) => unknown,
  ) {
    super();
  }

  override async grade(input: GradeInput<E>): Promise<Grade> {
    const got = this.pick(input);
    const want = input.task.target;
    const pass = stableEqual(got, want);
    return {
      id: this.id,
      pass,
      detail: pass ? "equal" : `got ${JSON.stringify(got)} want ${JSON.stringify(want)}`,
    };
  }
}

function stableEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

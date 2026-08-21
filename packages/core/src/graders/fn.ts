import { Grader, type Grade, type GradeInput } from "../grader.js";
import type { Environment } from "../environment.js";

export type FnGraderOpts<E extends Environment> = {
  readonly id: string;
  readonly kind?: "deterministic" | "model" | "human";
  readonly required?: boolean;
  readonly grade: (input: GradeInput<E>) => Grade | Promise<Grade>;
};

/**
 * Wrap a grading function. Use this when a domain already has pass/fail helpers
 * and you do not want an empty subclass per check.
 */
export class FnGrader<E extends Environment = Environment> extends Grader<E> {
  readonly id: string;
  readonly kind: "deterministic" | "model" | "human";
  override readonly required: boolean;
  private readonly fn: (input: GradeInput<E>) => Grade | Promise<Grade>;

  constructor(opts: FnGraderOpts<E>) {
    super();
    this.id = opts.id;
    this.kind = opts.kind ?? "deterministic";
    this.required = opts.required ?? true;
    this.fn = opts.grade;
  }

  override async grade(input: GradeInput<E>): Promise<Grade> {
    const g = await this.fn(input);
    if (g.id !== this.id) {
      return { ...g, id: this.id };
    }
    return g;
  }
}

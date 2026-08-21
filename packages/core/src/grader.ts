import type { Environment } from "./environment.js";
import type { Task } from "./task.js";
import type { Transcript } from "./transcript.js";

export type Grade = {
  readonly id: string;
  readonly pass: boolean;
  readonly score?: number;
  readonly detail: string;
};

export type GradeInput<E extends Environment = Environment> = {
  readonly task: Task;
  readonly env: E;
  readonly transcript: Transcript;
};

export abstract class Grader<E extends Environment = Environment> {
  abstract readonly id: string;
  abstract readonly kind: "deterministic" | "model" | "human";
  readonly required: boolean = true;
  abstract grade(input: GradeInput<E>): Promise<Grade>;
}

export function scoreOf(grade: Grade): number {
  if (grade.score !== undefined) return grade.score;
  return grade.pass ? 1 : 0;
}

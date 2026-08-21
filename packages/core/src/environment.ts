import type { Task } from "./task.js";

/**
 * Isolated world for one trial. Subclasses add domain state.
 * create() must return a cold copy. Trials must not share mutable state.
 */
export abstract class Environment {
  abstract readonly id: string;
  async dispose(): Promise<void> {}
}

export abstract class EnvironmentFactory<E extends Environment = Environment> {
  abstract readonly id: string;
  abstract create(task: Task): Promise<E>;
}

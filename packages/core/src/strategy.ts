import type { TrialContext } from "./context.js";
import type { Environment } from "./environment.js";

/**
 * Policy for attempting a task. Subclasses implement execute().
 * Do not override runTrial.
 */
export abstract class Strategy<E extends Environment = Environment> {
  abstract readonly id: string;

  /** Unstructured labels for reports and trial ids. The library does not interpret keys. */
  describe(): Record<string, unknown> {
    return { id: this.id };
  }

  protected async setup(_ctx: TrialContext<E>): Promise<void> {}
  abstract execute(ctx: TrialContext<E>): Promise<void>;
  protected async teardown(_ctx: TrialContext<E>): Promise<void> {}

  async runTrial(ctx: TrialContext<E>): Promise<void> {
    try {
      await this.setup(ctx);
      await this.execute(ctx);
    } finally {
      await this.teardown(ctx);
    }
  }
}

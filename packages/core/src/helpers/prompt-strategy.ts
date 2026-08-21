import type { TrialContext } from "../context.js";
import type { Environment } from "../environment.js";
import { Strategy } from "../strategy.js";

export class PromptStrategy<E extends Environment = Environment> extends Strategy<E> {
  constructor(
    readonly id: string,
    private readonly system: string | undefined,
    private readonly write: (ctx: TrialContext<E>, text: string) => void,
  ) {
    super();
  }

  override describe(): Record<string, unknown> {
    return { id: this.id, kind: "prompt", system: this.system ?? null };
  }

  override async execute(ctx: TrialContext<E>): Promise<void> {
    const res = await ctx.model.generate({
      messages: [
        ...(this.system ? [{ role: "system" as const, content: this.system }] : []),
        { role: "user", content: stringifyInput(ctx.task.input) },
      ],
    });
    ctx.transcript.record({ type: "text", text: res.text });
    this.write(ctx, res.text);
  }
}

export class ReplayStrategy<E extends Environment = Environment> extends Strategy<E> {
  constructor(
    readonly id: string,
    private readonly replay: (ctx: TrialContext<E>) => void | Promise<void>,
  ) {
    super();
  }

  override describe(): Record<string, unknown> {
    return { id: this.id, kind: "replay" };
  }

  override async execute(ctx: TrialContext<E>): Promise<void> {
    await this.replay(ctx);
  }
}

function stringifyInput(input: unknown): string {
  return typeof input === "string" ? input : JSON.stringify(input);
}

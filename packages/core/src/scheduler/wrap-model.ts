import { BudgetExceededError, RateLimitedError, type GenerateRequest, type GenerateResponse, type ModelPort } from "../model.js";
import { cacheKey, type CacheStore } from "./cache.js";
import { addUsage, emptyUsage } from "./budget.js";
import type { TrialBudget } from "../context.js";
import type { AdaptivePool } from "./pool.js";
import type { Usage } from "../model.js";

export type WrapOpts = {
  readonly inner: ModelPort;
  readonly pool: AdaptivePool;
  readonly budget: TrialBudget;
  readonly cache?: CacheStore;
  readonly signal: AbortSignal;
  readonly retries?: number;
};

export function wrapModel(opts: WrapOpts): { model: ModelPort; usage: () => Usage } {
  let usage = emptyUsage();
  const retries = opts.retries ?? 3;

  const model: ModelPort = {
    id: opts.inner.id,
    generate: async (req: GenerateRequest): Promise<GenerateResponse> => {
      if (opts.signal.aborted) throw new Error("aborted");
      if (opts.budget.remainingMs() <= 0) throw new BudgetExceededError("ms");
      if (opts.budget.remainingTokens() <= 0) throw new BudgetExceededError("tokens");
      if (opts.budget.remainingUsd() <= 0) throw new BudgetExceededError("usd");

      const key = opts.cache ? cacheKey(opts.inner.id, req) : undefined;
      if (key && opts.cache) {
        const hit = await opts.cache.get(key);
        if (hit) return hit;
      }

      let last: unknown;
      for (let attempt = 0; attempt <= retries; attempt++) {
        try {
          const res = await opts.pool.run(() => opts.inner.generate(req));
          opts.pool.onSuccess();
          const u = res.usage;
          if (u) {
            usage = addUsage(usage, u);
            opts.budget.charge({
              tokens: u.inputTokens + u.outputTokens,
              usd: u.costUsd ?? 0,
            });
          }
          if (key && opts.cache) await opts.cache.set(key, res);
          return res;
        } catch (err) {
          last = err;
          if (err instanceof RateLimitedError) {
            opts.pool.onRateLimit();
            const wait = err.retryAfterMs ?? 250 * 2 ** attempt;
            await sleep(wait, opts.signal);
            continue;
          }
          throw err;
        }
      }
      throw last instanceof Error ? last : new Error(String(last));
    },
  };

  return { model, usage: () => usage };
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(new Error("aborted"));
    };
    if (signal.aborted) {
      clearTimeout(t);
      reject(new Error("aborted"));
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

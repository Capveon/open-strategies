import { BudgetExceededError, type GenerateRequest, type GenerateResponse, type ModelPort } from "../model.js";

/**
 * Count costUsd from inner usage and fail when a spend cap is crossed.
 * Share one instance across an experiment for a global fuse. Per-trial caps
 * still belong on Experiment.limits.
 */
export class BudgetedModel implements ModelPort {
  spentUsd = 0;

  constructor(
    private readonly inner: ModelPort,
    readonly maxUsd: number,
    readonly id = inner.id,
  ) {
    if (!(maxUsd > 0) || !Number.isFinite(maxUsd)) {
      throw new Error("BudgetedModel maxUsd must be a finite number > 0");
    }
  }

  async generate(req: GenerateRequest): Promise<GenerateResponse> {
    if (this.spentUsd >= this.maxUsd) throw new BudgetExceededError("usd");
    const res = await this.inner.generate(req);
    const add = res.usage?.costUsd ?? 0;
    if (add > 0) this.spentUsd += add;
    return res;
  }
}

import { describe, expect, it } from "vitest";
import { AdaptivePool, Pool } from "../src/scheduler/pool.js";

describe("Pool", () => {
  it("caps concurrency", async () => {
    const p = new Pool(2);
    let current = 0;
    let peak = 0;
    await Promise.all(
      Array.from({ length: 6 }, () =>
        p.run(async () => {
          current += 1;
          peak = Math.max(peak, current);
          await new Promise((r) => setTimeout(r, 15));
          current -= 1;
        }),
      ),
    );
    expect(peak).toBe(2);
  });

  it("AIMD lowers the cap on rate limit", () => {
    const p = new AdaptivePool(2, 8, 16);
    expect(p.max).toBe(8);
    p.onRateLimit();
    expect(p.max).toBe(4);
    p.onRateLimit();
    expect(p.max).toBe(2);
    for (let i = 0; i < 8; i++) p.onSuccess();
    expect(p.max).toBe(3);
  });
});

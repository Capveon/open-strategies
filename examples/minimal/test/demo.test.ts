import { run } from "@open-strategies/core";
import { report } from "@open-strategies/stats";
import { describe, expect, it } from "vitest";
import { demo, experiment } from "../src/demo.ts";

describe("minimal example", () => {
  it("single arm passes every capital", async () => {
    const log = await run(experiment("correct"));
    const r = report(log);
    expect(r.arms[0]?.passRate).toBe(1);
    expect(r.brokenTasks).toEqual([]);
  });

  it("A/B marks the correct strategy as winner", async () => {
    const md = await demo();
    expect(md).toContain("direct wins");
    expect(md).not.toContain("confused wins");
  });
});

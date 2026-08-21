import { MemoryCache, run } from "@open-strategies/core";
import { report } from "@open-strategies/stats";
import { describe, expect, it } from "vitest";
import { GuessStrategy, RetrieveStrategy, RetrievedGrader, answerGrader, deskModel } from "../src/agent.ts";
import { demo, deskExperiment } from "../src/demo.ts";
import { DESK_TASKS, DeskEnv, DeskFactory } from "../src/env.ts";

describe("support desk application", () => {
  it("retrieve beats guess on answer+retrieval graders", async () => {
    const md = await demo();
    expect(md).toContain("retrieve wins");
    const log = await run(deskExperiment({ epochs: 3 }));
    const r = report(log, { seed: 2 });
    const retrieve = r.arms.find((a) => a.id === "retrieve");
    const guess = r.arms.find((a) => a.id === "guess");
    expect(retrieve?.passRate).toBe(1);
    expect(guess?.passRate).toBe(0);
    expect(r.comparisons[0]?.winner).toBe("a");
  });

  it("isolates environments across trials", async () => {
    const seen = new Set<DeskEnv>();
    const factory = new DeskFactory("desk-v1");
    const env = {
      id: factory.id,
      async create(task: (typeof DESK_TASKS)[number]) {
        const e = await factory.create(task);
        seen.add(e);
        return e;
      },
    };
    await run({
      name: "iso",
      tasks: DESK_TASKS,
      env: env as DeskFactory,
      epochs: 2,
      model: deskModel(),
      arms: [{ strategy: new RetrieveStrategy() }],
      graders: [answerGrader],
    });
    expect(seen.size).toBe(DESK_TASKS.length * 2);
    const arr = [...seen];
    arr[0]!.answer = "mutated";
    expect(arr[1]!.answer).not.toBe("mutated");
  });

  it("skips the model judge when a required deterministic grader fails", async () => {
    let judgeCalls = 0;
    const judge = new (class extends RetrievedGrader {
      override readonly id = "llm-judge";
      override readonly kind = "model" as const;
      override async grade(input: Parameters<RetrievedGrader["grade"]>[0]) {
        judgeCalls += 1;
        return super.grade(input);
      }
    })();
    await run({
      name: "skip-judge",
      tasks: DESK_TASKS,
      env: new DeskFactory("desk-v1"),
      epochs: 1,
      model: deskModel(),
      arms: [{ strategy: new GuessStrategy() }],
      graders: [new RetrievedGrader(), judge],
    });
    expect(judgeCalls).toBe(0);
  });

  it("runs faster in parallel than serially", async () => {
    const delayMs = 20;
    const exp = deskExperiment({ delayMs, epochs: 2 });
    const tParallel = Date.now();
    await run(exp, { concurrency: { model: 32, judge: 8, sandbox: 32, cpu: 8 } });
    const parallelMs = Date.now() - tParallel;

    const tSerial = Date.now();
    await run(exp, { concurrency: { model: 1, judge: 1, sandbox: 1, cpu: 1 } });
    const serialMs = Date.now() - tSerial;

    expect(parallelMs).toBeLessThan(serialMs * 0.7);
  });

  it("resumes completed trials from a cache of generations", async () => {
    const cache = new MemoryCache();
    const exp = deskExperiment({ epochs: 1 });
    const first = await run(exp, { cache });
    const second = await run(exp, { cache });
    expect(second.trials.length).toBe(first.trials.length);
  });
});

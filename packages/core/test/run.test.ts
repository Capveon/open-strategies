import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  BudgetedModel,
  BudgetExceededError,
  Environment,
  EnvironmentFactory,
  EqualsGrader,
  FnGrader,
  FnModel,
  PointwiseRubricJudge,
  PromptStrategy,
  RegexGrader,
  ScriptedModel,
  parseTask,
  run,
  sha256,
  validateExperiment,
  type Task,
} from "../src/index.js";

class Box extends Environment {
  readonly id: string;
  output = "";
  readonly bag: string[];
  constructor(id: string, bag: string[]) {
    super();
    this.id = id;
    this.bag = bag;
  }
}

class BoxFactory extends EnvironmentFactory<Box> {
  readonly id = "box";
  readonly shared: string[] = [];
  async create(): Promise<Box> {
    return new Box("box", [...this.shared]);
  }
}

const tasks: Task[] = [
  { id: "t1", input: "hello", target: "hello" },
  { id: "t2", input: "world", target: "world" },
];

describe("primitives", () => {
  it("parses tasks", () => {
    const t = parseTask({ id: "a", input: 1, target: 2, metadata: { k: "v" } });
    expect(t.id).toBe("a");
    expect(t.metadata?.k).toBe("v");
  });

  it("hashes stably regardless of key order", () => {
    expect(sha256({ b: 1, a: 2 })).toBe(sha256({ a: 2, b: 1 }));
  });

  it("rejects mixing env and model overrides without factorial", () => {
    const env = new BoxFactory();
    const model = new FnModel("m", () => ({ text: "x" }));
    expect(() =>
      validateExperiment({
        name: "x",
        tasks,
        env,
        epochs: 1,
        model,
        arms: [
          { strategy: new PromptStrategy<Box>("s1", undefined, (c, t) => (c.env.output = t)), env },
          { strategy: new PromptStrategy<Box>("s2", undefined, (c, t) => (c.env.output = t)), model },
        ],
        graders: [],
      }),
    ).toThrow(/factorial/);
  });
});

describe("isolation", () => {
  it("does not share env state across trials", async () => {
    const factory = new BoxFactory();
    const model = new FnModel("echo", (req) => ({
      text: String(req.messages.at(-1)?.content),
    }));
    const write = (ctx: { env: Box }, text: string) => {
      ctx.env.output = text;
      ctx.env.bag.push(text);
    };
    await run({
      name: "iso",
      tasks,
      env: factory,
      epochs: 2,
      model,
      arms: [{ strategy: new PromptStrategy<Box>("p", undefined, write) }],
      graders: [new EqualsGrader<Box>("eq", (i) => i.env.output)],
    });
    expect(factory.shared).toEqual([]);
  });
});

describe("run", () => {
  it("scores a passing prompt strategy", async () => {
    const log = await run({
      name: "echo",
      tasks,
      env: new BoxFactory(),
      epochs: 2,
      model: new FnModel("echo", (req) => ({
        text: String(req.messages.at(-1)?.content),
        usage: { inputTokens: 1, outputTokens: 1, costUsd: 0.01 },
      })),
      arms: [{ strategy: new PromptStrategy<Box>("p", undefined, (c, t) => (c.env.output = t)) }],
      graders: [new EqualsGrader<Box>("eq", (i) => i.env.output), new RegexGrader<Box>("re", /.+/, (i) => i.env.output)],
    });
    expect(log.trials).toHaveLength(4);
    expect(log.trials.every((t) => t.grades.every((g) => g.pass))).toBe(true);
  });

  it("skips model graders after a required deterministic fail", async () => {
    let judged = 0;
    const judge = new PointwiseRubricJudge<Box>({
      model: new FnModel("judge", () => {
        judged += 1;
        return { text: JSON.stringify({ pass: true, evidence: "x", detail: "ok" }) };
      }),
      rubric: "pass if any output",
    });
    await run({
      name: "skip",
      tasks: [{ id: "t", input: "nope", target: "yes" }],
      env: new BoxFactory(),
      epochs: 1,
      model: new FnModel("m", () => ({ text: "nope" })),
      arms: [{ strategy: new PromptStrategy<Box>("p", undefined, (c, t) => (c.env.output = t)) }],
      graders: [new EqualsGrader<Box>("eq", (i) => i.env.output), judge],
    });
    expect(judged).toBe(0);
  });

  it("resumes from jsonl", async () => {
    const dir = await mkdtemp(join(tmpdir(), "os-"));
    const path = join(dir, "log.jsonl");
    const exp = {
      name: "resume",
      tasks: [{ id: "t", input: "a", target: "a" }],
      env: new BoxFactory(),
      epochs: 1,
      model: new ScriptedModel("s", [{ text: "a" }, { text: "a" }]),
      arms: [{ strategy: new PromptStrategy<Box>("p", undefined, (c, t) => (c.env.output = t)) }],
      graders: [new EqualsGrader<Box>("eq", (i) => i.env.output)],
    };
    const first = await run(exp, { resume: path });
    expect(first.trials).toHaveLength(1);
    const second = await run(exp, { resume: path });
    expect(second.trials).toHaveLength(1);
    expect((exp.model as ScriptedModel).requests).toHaveLength(1);
    await rm(dir, { recursive: true, force: true });
  });

  it("runs jobs concurrently", async () => {
    let current = 0;
    let peak = 0;
    const model = new FnModel("slow", async (req) => {
      current += 1;
      peak = Math.max(peak, current);
      await new Promise((r) => setTimeout(r, 30));
      current -= 1;
      return { text: String(req.messages.at(-1)?.content) };
    });
    const many: Task[] = Array.from({ length: 8 }, (_, i) => ({
      id: `t${i}`,
      input: "x",
      target: "x",
    }));
    await run(
      {
        name: "par",
        tasks: many,
        env: new BoxFactory(),
        epochs: 1,
        model,
        arms: [{ strategy: new PromptStrategy<Box>("p", undefined, (c, t) => (c.env.output = t)) }],
        graders: [],
      },
      { concurrency: { model: 8, sandbox: 8, judge: 2, cpu: 2 }, score: false },
    );
    expect(peak).toBeGreaterThan(1);
  });

  it("allows the same strategy with per-arm environments", async () => {
    const strat = new PromptStrategy<Box>("p", undefined, (c, t) => (c.env.output = t));
    const log = await run({
      name: "envs",
      tasks: [{ id: "t", input: "x", target: "x" }],
      env: new BoxFactory(),
      epochs: 1,
      model: new FnModel("m", () => ({ text: "x" })),
      arms: [
        { strategy: strat, env: new BoxFactory() },
        { strategy: strat, env: new (class extends BoxFactory { override readonly id = "box-b"; })() },
      ],
      graders: [new EqualsGrader<Box>("eq", (i) => i.env.output)],
    });
    expect(new Set(log.trials.map((t) => t.strategyId)).size).toBe(2);
    expect(log.trials.every((t) => t.grades.every((g) => g.pass))).toBe(true);
  });
});

describe("FnGrader", () => {
  it("grades from a function and can be optional", async () => {
    const log = await run({
      name: "fn",
      tasks: [{ id: "t", input: "ok", target: "ok" }],
      env: new BoxFactory(),
      epochs: 1,
      model: new FnModel("m", () => ({ text: "ok" })),
      arms: [{ strategy: new PromptStrategy<Box>("p", undefined, (c, t) => (c.env.output = t)) }],
      graders: [
        new FnGrader<Box>({
          id: "len",
          grade: (i) => ({
            id: "len",
            pass: i.env.output.length > 0,
            detail: i.env.output,
          }),
        }),
        new FnGrader<Box>({
          id: "soft",
          required: false,
          grade: () => ({ id: "soft", pass: false, detail: "ignored" }),
        }),
      ],
    });
    expect(log.trials[0]?.grades.find((g) => g.id === "len")?.pass).toBe(true);
    expect(log.trials[0]?.grades.find((g) => g.id === "soft")?.pass).toBe(false);
  });
});

describe("BudgetedModel", () => {
  it("throws once spend reaches the cap", async () => {
    const inner = new FnModel("m", () => ({
      text: "x",
      usage: { inputTokens: 1, outputTokens: 1, costUsd: 1 },
    }));
    const model = new BudgetedModel(inner, 1);
    await model.generate({ messages: [] });
    await expect(model.generate({ messages: [] })).rejects.toBeInstanceOf(BudgetExceededError);
    expect(model.spentUsd).toBe(1);
  });
});

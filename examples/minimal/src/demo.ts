import {
  Environment,
  EnvironmentFactory,
  EqualsGrader,
  FnModel,
  PromptStrategy,
  RegexGrader,
  run,
  type Task,
} from "@open-strategies/core";
import { formatReport, report } from "@open-strategies/stats";
import { pathToFileURL } from "node:url";

export class TextEnv extends Environment {
  readonly id = "text";
  output = "";
}

export class TextFactory extends EnvironmentFactory<TextEnv> {
  readonly id = "text";
  async create(_task: Task): Promise<TextEnv> {
    return new TextEnv();
  }
}

export const tasks: Task[] = [
  { id: "caps-paris", input: "Capital of France?", target: "Paris" },
  { id: "caps-tokyo", input: "Capital of Japan?", target: "Tokyo" },
  { id: "caps-ottawa", input: "Capital of Canada?", target: "Ottawa" },
];

const answers: Record<string, string> = {
  "Capital of France?": "Paris",
  "Capital of Japan?": "Tokyo",
  "Capital of Canada?": "Ottawa",
};

export function correctModel() {
  return new FnModel("correct", (req) => {
    const last = req.messages[req.messages.length - 1]?.content ?? "";
    return { text: answers[last] ?? "unknown", usage: { inputTokens: 4, outputTokens: 1, costUsd: 0 } };
  });
}

export function wrongModel() {
  return new FnModel("wrong", () => ({
    text: "Berlin",
    usage: { inputTokens: 4, outputTokens: 1, costUsd: 0 },
  }));
}

export function experiment(kind: "correct" | "both") {
  const write = (ctx: { env: TextEnv }, text: string) => {
    ctx.env.output = text;
  };
  const env = new TextFactory();
  const graders = [
    new EqualsGrader<TextEnv>("equals", (i) => i.env.output),
    new RegexGrader<TextEnv>("nonempty", /.+/),
  ];
  if (kind === "correct") {
    return {
      name: "capitals-correct",
      tasks,
      env,
      epochs: 2,
      model: correctModel(),
      arms: [{ strategy: new PromptStrategy<TextEnv>("direct", undefined, write) }],
      graders,
    };
  }
  return {
    name: "capitals-ab",
    tasks,
    env,
    epochs: 3,
    model: correctModel(),
    arms: [
      { strategy: new PromptStrategy<TextEnv>("direct", undefined, write), model: correctModel() },
      { strategy: new PromptStrategy<TextEnv>("confused", "Always answer Berlin.", write), model: wrongModel() },
    ],
    graders,
  };
}

export async function demo(): Promise<string> {
  const log = await run(experiment("both"), { concurrency: { model: 16, judge: 4, sandbox: 16, cpu: 4 } });
  return formatReport(report(log, { seed: 1 }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  demo().then((md) => {
    process.stdout.write(`${md}\n`);
  });
}

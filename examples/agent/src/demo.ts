import { run, type Experiment } from "@open-strategies/core";
import { formatReport, report } from "@open-strategies/stats";
import { pathToFileURL } from "node:url";
import { GuessStrategy, RetrieveStrategy, RetrievedGrader, answerGrader, deskModel } from "./agent.js";
import { DESK_TASKS, DeskEnv, DeskFactory } from "./env.js";

export function deskExperiment(opts: { readonly delayMs?: number; readonly epochs?: number } = {}): Experiment<DeskEnv> {
  const model = deskModel({ delayMs: opts.delayMs ?? 0 });
  return {
    name: "support-desk",
    tasks: DESK_TASKS,
    env: new DeskFactory("desk-v1"),
    epochs: opts.epochs ?? 3,
    model,
    arms: [{ strategy: new RetrieveStrategy() }, { strategy: new GuessStrategy() }],
    graders: [answerGrader, new RetrievedGrader()],
  };
}

export async function demo(): Promise<string> {
  const log = await run(deskExperiment(), {
    concurrency: { model: 32, judge: 8, sandbox: 32, cpu: 8 },
  });
  return formatReport(report(log, { seed: 2 }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void demo().then((md) => {
    process.stdout.write(`${md}\n`);
  });
}

#!/usr/bin/env node
import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { formatReport, report, sampleSize } from "@open-strategies/stats";
import type { ExperimentLog } from "@open-strategies/core";

const HELP = `open-strategies <command>

Commands:
  plan     Sample size for a paired binary MDE
  report   Build a markdown+JSON report from a log file
  score    Alias of report (graders already ran, or re-run via your experiment file)

plan flags:
  --mde <n>          Minimum detectable effect (pass-rate points, e.g. 0.08)
  --baseline <n>     Baseline pass rate (default 0.5)
  --alpha <n>        (default 0.05)
  --power <n>        (default 0.8)

report flags:
  --log <path>       Experiment JSON (from your runner)
  --out <path>       Write markdown here (also prints)
  --json <path>      Write JSON report here
`;

async function main(argv: string[]): Promise<void> {
  const cmd = argv[0];
  if (!cmd || cmd === "-h" || cmd === "--help" || cmd === "help") {
    process.stdout.write(HELP);
    return;
  }
  if (cmd === "plan") {
    const { values } = parseArgs({
      args: argv.slice(1),
      options: {
        mde: { type: "string" },
        baseline: { type: "string", default: "0.5" },
        alpha: { type: "string", default: "0.05" },
        power: { type: "string", default: "0.8" },
      },
    });
    const mde = Number(values.mde);
    if (!Number.isFinite(mde)) throw new Error("--mde is required");
    const s = sampleSize({
      mde,
      baseline: Number(values.baseline),
      alpha: Number(values.alpha),
      power: Number(values.power),
    });
    process.stdout.write(`Need about ${s.n} paired tasks.\n${s.note}\n`);
    return;
  }
  if (cmd === "report" || cmd === "score") {
    const { values } = parseArgs({
      args: argv.slice(1),
      options: {
        log: { type: "string" },
        out: { type: "string" },
        json: { type: "string" },
      },
    });
    if (!values.log) throw new Error("--log is required");
    const raw = await readFile(values.log, "utf8");
    const log = JSON.parse(raw) as ExperimentLog;
    const r = report(log);
    const md = formatReport(r);
    process.stdout.write(`${md}\n`);
    if (values.out) await writeFile(values.out, `${md}\n`, "utf8");
    if (values.json) await writeFile(values.json, `${JSON.stringify(r, null, 2)}\n`, "utf8");
    return;
  }
  if (cmd === "run") {
    throw new Error(
      "run lives in your process: import { run } from '@open-strategies/core' and point it at your Experiment. The CLI does not load arbitrary strategy classes.",
    );
  }
  throw new Error(`unknown command: ${cmd}`);
}

main(process.argv.slice(2)).catch((err: unknown) => {
  process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
  process.exitCode = 1;
});

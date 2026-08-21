# open-strategies

Compare LLM strategies with isolated trials and statistical reports.

Subclass `Strategy` and `Grader`. Give each trial a cold `Environment`. Run an `Experiment`. Read the CI, not a naked percentage.

```ts
import { run } from "@open-strategies/core";
import { formatReport, report } from "@open-strategies/stats";

const log = await run({
  name: "retrieve-vs-guess",
  tasks,
  env: new DeskFactory("v1"),
  epochs: 3,
  model,
  arms: [{ strategy: new RetrieveStrategy() }, { strategy: new GuessStrategy() }],
  graders: [new AnswerGrader(), new RetrievedGrader()],
});

console.log(formatReport(report(log)));
```

Node 22+. MIT.

## Install

```bash
pnpm add @open-strategies/core @open-strategies/stats
```

## Five primitives

| Type | Role |
| --- | --- |
| `Task` | `{ id, input, target? }` |
| `Environment` | Isolated world. Factory returns a cold copy per trial. |
| `Strategy` | `setup` / `execute` / `teardown`. Do not override `runTrial`. |
| `Grader` | Scores transcript and/or env. `kind` is `deterministic`, `model`, or `human`. |
| `Experiment` | Arms x tasks x epochs. Optional per-arm env or model. |

Skills, tools, prompts, memory, and product nouns live in *your* subclasses. The library does not name them.

`describe()` on a strategy is unstructured labels for reports and trial ids.

## Run

Jobs are `arm x task x epoch`, interleaved so paired arms stay close in time. Named pools: model, judge, sandbox, cpu. Adaptive AIMD on 429. Generation cache. JSONL resume. Required deterministic fails skip model judges.

```ts
await run(experiment, {
  concurrency: { model: 32, judge: 16, sandbox: 32, cpu: 8 },
  resume: ".open-strategies/log.jsonl",
  cache: ".open-strategies/cache",
});
```

## Report

Paired permutation, Wilson intervals, McNemar, `pass@k` and `pass^k`. Verdicts: win, tie, underpowered, inconclusive.

```bash
pnpm exec open-strategies plan --mde 0.08 --baseline 0.5
pnpm exec open-strategies report --log log.json --out report.md --json report.json
```

`run` is a TypeScript import. The CLI does not load your strategy classes.

## Examples

- [`examples/minimal`](examples/minimal): prompt vs prompt, regex + equals graders
- [`examples/agent`](examples/agent): a support desk with tools in the environment

```bash
pnpm install
pnpm test
pnpm --filter @open-strategies/example-agent demo
```

## Packages

| Package | What |
| --- | --- |
| `@open-strategies/core` | primitives, scheduler, judges |
| `@open-strategies/stats` | inference + markdown report |
| `@open-strategies/cli` | `plan` and `report` |

## Docs

- [Primitives](docs/primitives.md)
- [Scheduler](docs/scheduler.md)
- [Stats](docs/stats.md)
- [Contributing](CONTRIBUTING.md)

## License

MIT. Copyright 2026 Capveon.

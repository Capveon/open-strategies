# Changelog

## Unreleased

- `FnGrader` wraps a grade function (optional `required` / `kind`)
- `BudgetedModel` enforces a spend cap from inner `usage.costUsd`
- Arm identity is `strategy[/env][/model]` so the same strategy can be reused across environments
- `mcnemar` no longer returns `NaN` when there are 1024 or more discordant pairs

## 0.1.0

- Five primitives: Task, Environment, Strategy, Grader, Experiment
- Parallel runner with named pools, cache, resume, skip-the-judge
- Stats: Wilson, McNemar, paired permutation, pass@k, pass^k
- Pointwise rubric judge and pairwise swap-and-agree judge
- CLI `plan` and `report`
- Minimal and support-desk examples

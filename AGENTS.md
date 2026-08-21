# Agent notes

This is a TypeScript eval library. Five user types: Task, Environment, Strategy, Grader, Experiment. Everything else is a subclass or infrastructure.

Do not add Capveon product types to `packages/core`. No skills, tools lists, MCP, ontology, or surfaces in the public API.

`pnpm check` must stay green. Prefer tests in the package you changed, plus `examples/agent` when the runner behavior moves.

Docs and comments: no em dashes.

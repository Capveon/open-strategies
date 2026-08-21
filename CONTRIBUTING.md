# Contributing

## Setup

Node 22+, pnpm 9.

```bash
pnpm install
pnpm check
```

`pnpm check` is typecheck then tests, including both examples.

## Layout

```
packages/core     primitives and runner
packages/stats    inference
packages/cli      plan / report
examples/minimal  prompt A/B
examples/agent    tool-using agent A/B
docs              short notes, not a second README
```

Keep the core ignorant of product nouns. If a change needs "skills" or "ontology" in `@open-strategies/core`, it belongs in a subclass.

## Rules

1. No new primitive without a failing test that the old five cannot express.
2. Strategy subclasses implement `execute`. Do not override `runTrial`.
3. Environment factories return a cold world. Prove isolation in tests when you touch env.
4. Reports must not declare a winner from a point estimate alone.
5. Docs: short sentences. No em dashes.

## PR

- One concern per PR.
- Tests for the behavior you changed.
- `pnpm check` green.
- Update `CHANGELOG.md` under Unreleased.

Use the pull request template. For bugs, include the experiment shape (tasks, epochs, graders), not just a stack trace.

## Release

Packages share the version in each `package.json`. Tag `v0.x.y`. Publish `packages/*` to npm. Examples stay private.

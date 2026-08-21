# examples/agent

A support desk. Policy lives in the environment. `RetrieveStrategy` searches and reads. `GuessStrategy` answers without tools.

```bash
pnpm --filter @open-strategies/example-agent test
pnpm --filter @open-strategies/example-agent demo
```

Retrieve should win on answer + retrieval graders. Guess always says "refund" and never reads a doc.

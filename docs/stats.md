# Stats

`report(log)` never prints a winner from a raw pass rate.

| Question | Method |
| --- | --- |
| Pass rate CI | Wilson |
| A vs B, general | Sign-flip permutation on paired score diffs |
| A vs B, binary | McNemar exact on discordant pairs |
| At least one success in k | `pass@k` |
| All k succeed | `pass^k` |
| Judge vs gold | Cohen's kappa |
| Many arms | Pairwise tests (BH is exported for your own use) |
| How many tasks | `sampleSize({ mde, baseline })` |

Verdicts:

- `win` if the paired CI excludes 0 and p < 0.05
- `inconclusive` if not
- `underpowered` if you passed `mde` and the CI is wider than 2 * mde while still crossing 0
- `tie` if the observed diff is 0

0% on every trial of a task with k >= 3 is listed as a possibly broken task.

CLI:

```bash
open-strategies plan --mde 0.08 --baseline 0.5 --power 0.8
open-strategies report --log log.json
```

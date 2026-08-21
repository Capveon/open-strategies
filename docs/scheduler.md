# Scheduler

Job graph: for each task, for each epoch, for each arm. Arms are interleaved on the same task so pairing is not confounded by time of day.

Pools (defaults):

| Name | Default | Holds |
| --- | --- | --- |
| sandbox | 32 | env create, execute, grade, dispose |
| model | 32, adaptive 4..32 | `ModelPort.generate` |
| judge | 16, adaptive 4..16 | model graders and pairwise |
| cpu | `os.cpus()` | deterministic graders |

Adaptive pools use AIMD: +1 after a streak of successes, x0.5 on `RateLimitedError`.

Other:

- Content-addressed generation cache (memory or directory)
- JSONL resume keyed by trial id
- Experiment budgets: USD, tokens, wall clock
- `score: false` to generate now and grade later
- Trial id = hash(library version, experiment, strategy id, describe(), env id, task id, epoch)

In-process isolation is the sandbox. Docker is not required.

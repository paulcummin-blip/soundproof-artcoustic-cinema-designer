# ADI absorption advice: validation

Benchmark: `experiments/absorption-advice/benchmark.mjs`, production room-transfer engine, five frozen benchmark rooms (`test/fixtures/primaryLedBenchmark.mjs`), 13 December 2026. Baseline is a uniform 0.30; subwoofers at the recorded cabinet positions; preview physics (reflections off) at 8 points per octave, the Stage 1 discovery resolution. Single thread, Node, so a browser worker should be of the same order.

## Search cost and result

| Room | Primary seats | Simulations | Time | Advice |
|---|---|---|---|---|
| SUB3-12 test room | 2 | 5 | 0.6 s | none |
| Dixon Cinema Room | 3 | 5 | 1.1 s | none |
| A · Primary only | 3 | 5 | 0.2 s | none |
| B · Two rows | 3 | 5 | 1.2 s | none |
| C · Three rows | 6 | 5 | 3.5 s | front wall and rear wall |

Five simulations is the baseline plus two levels (0.40, 0.50) on each of the front and rear walls. No room still had a broad Primary cancellation of 8 dB or more, so side walls, ceiling and floor were not searched (the full search is at most 11 simulations). The cost follows the room's size and seat count: about 40 to 700 ms per simulation.

Room C: worst Primary seat spread 25.9 dB to 18.6 dB (front wall 0.50, then rear wall 0.50); Primary response quality 10.3 dB to 9.5 dB; no broad cancellation before or after.

## Plausibility (uniform 0.20 / 0.30 / 0.40 / 0.50)

- SUB3-12, Dixon and A: Primary response quality improves monotonically with absorption (for example Dixon 6.35, 5.37, 4.69, 4.21 dB), and seat spread is flat or improves. Consistent with lower modal Q smoothing the Primary seats' responses.
- A at 0.20 develops a 10.6 dB broad Primary cancellation that disappears at 0.30 and above.
- B is not monotonic: seat spread worsens from 0.30 to 0.50 (1.4 to 2.6 dB) and a broad cancellation appears at 0.20. The step judgement therefore finds nothing worthwhile and shows no advice. A global increase can redistribute the modal pattern between seats; the per-surface, per-seat judgement is what protects against that.
- C: seat spread falls steadily with absorption (31.6, 25.9, 20.6, 14.9 dB) while response quality is flat.

No result was physically implausible. Absorption changes only modal damping through the existing engine; this is relative advice, not a treatment specification.

## What was not measured

No measured (REW) data was compared; this validation covers plausibility and cost only.

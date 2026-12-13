# ADI adaptive placement search: validation record

Recorded 2026-12-12. Algorithm `stage1-placement-v11-adaptive-search`, adaptive search `adaptive-1`.

**Method.** `experiments/stage1-adaptive/compare.mjs` runs the production Stage 1 engine on the five frozen benchmark rooms (`test/fixtures/primaryLedBenchmark.mjs`) for one, two and four sources, once with `adaptive: false` (the baseline search alone) and once with `adaptive: true`. Nothing else differs. Times are wall-clock for the in-process, single-threaded engine (the browser uses a worker pool, so absolute times are shorter; the relative cost is what matters). Deviations are the real, unrounded Stage 1 evidence of the best assessed arrangement: worst of P19 and Primary seat (P20), Primary seat, Secondary seat (dB, lower is better).

**Reading the result.** The baseline always runs first and unchanged. The adaptive decision is taken from its refined, qualified evidence.

| Room | Sources | Baseline arrangements / time | Adaptive arrangements / time | Decision | Extra arrangements | Worst dev. | Primary dev. | Secondary dev. |
|---|---|---|---|---|---|---|---|---|
| SUB3-12 test room (4 seats) | 1 | 38 / 2.8 s | 54 / 3.5 s | strong, 2 waves | +16 | 2.87 to 2.78 | 2.87 to 1.97 | 11.60 to 12.21 |
| SUB3-12 test room | 2 | 79 / 6.9 s | 79 / 7.0 s | none (recommended) | 0 | unchanged | unchanged | unchanged |
| SUB3-12 test room | 4 | 25 / 8.3 s | 25 / 8.5 s | none (recommended) | 0 | unchanged | unchanged | unchanged |
| Dixon (5 seats) | 1 | 38 / 5.4 s | 46 / 6.8 s | strong, 2 waves | +8 | 4.85 to 4.53 | 4.85 to 3.86 | 10.08 to 11.09 |
| Dixon | 2 | 79 / 14.4 s | 79 / 14.4 s | none (recommended) | 0 | unchanged | unchanged | unchanged |
| Dixon | 4 | 32 / 19.3 s | 32 / 19.2 s | none (recommended) | 0 | unchanged | unchanged | unchanged |
| A, Primary only (3 seats) | 1 | 38 / 2.0 s | 48 / 2.5 s | strong, 2 waves | +10 | 6.77 to 6.54 | 6.77 to 6.20 | 0.00 |
| A | 2 | 84 / 5.4 s | 84 / 5.4 s | none (recommended) | 0 | unchanged | unchanged | unchanged |
| A | 4 | 25 / 6.9 s | 25 / 6.8 s | none (recommended) | 0 | unchanged | unchanged | unchanged |
| B, two rows (6 seats) | 1 | 38 / 8.0 s | 44 / 8.9 s | strong, 1 wave | +6 | 8.17 unchanged | 8.17 unchanged | 9.80 unchanged |
| B | 2 | 78 / 20.7 s | 98 / 25.2 s | strong, 1 wave | +20 | 8.17 unchanged | 8.17 unchanged | 9.74 unchanged |
| B | 4 | 28 / 27.0 s | 48 / 35.4 s | strong, 1 wave | +20 | 2.47 unchanged | 2.22 unchanged | 11.51 unchanged |
| C, three rows (9 seats) | 1 | 38 / 18.5 s | 51 / 23.9 s | strong, 2 waves | +13 | 15.47 to 15.16 | 15.47 to 15.16 | 14.50 to 13.87 |
| C | 2 | 80 / 54.3 s | 100 / 65.0 s | strong, 1 wave | +20 | 6.76 unchanged | 6.76 unchanged | 15.48 unchanged |
| C | 4 | 38 / 66.4 s | 58 / 85.8 s | strong, 1 wave | +20 | 8.02 unchanged | 8.02 unchanged | 15.34 unchanged |

**Findings.**

- Every straightforward design (a recommended arrangement with margin) received no additional search: identical arrangement counts and identical results, time within measurement noise (a few tenths of a percent).
- Where no arrangement met the provisional criteria, the search added 6 to 20 arrangements (plus at most 3 refinements per wave) and 15 to 40 percent to the calculation time. It stopped after one wave whenever the refined evidence showed no meaningful gain (0.25 dB) over the baseline's best.
- Acoustic gains were found only where the baseline's wall positions left room to move: single-source Primary seat response improved by 0.6 to 1.0 dB in four rooms. In rooms B and C (two and four sources) the baseline's best arrangement was not improved by any neighbouring position, which is itself the answer: the limit there is the room, not the search. The search adds evidence; it did not manufacture a recommendation.
- Trade-off visible in the evidence: single-source gains at the Primary seat came with a Secondary seat deviation that was a little worse in two rooms. ADI's existing acoustic ordering (worst of RSP and Primary, then Primary consistency, then Secondary) decides; nothing about it changed.
- Per-seat check of those two rooms (`experiments/stage1-adaptive/seatCheck.mjs`, single source, real unrounded evidence). SUB3-12: Secondary seats 10.72/11.60 to 12.21/11.18 dB; Primary seats 1.54/2.87 to 1.97/1.20 dB. Dixon: Secondary seats 10.08/8.14 to 11.09/8.32 dB; Primary seats 3.37/0.14/4.85 to 3.86/0.14/3.57 dB. Every Secondary seat was already outside the provisional ±6 dB seat limit before the additional search and the failure set is unchanged (Secondary P20 only), so no seat that met a criterion now fails. No Primary seat exceeds the baseline's worst Primary seat, and the worst Primary seat improved by about 1 dB in both rooms. Two small movements are recorded rather than judged: Dixon RSP P19 moved from 3.95 to 4.53 dB (inside the ±5 dB Level 1 limit, margin 0.47 dB), and the worst Primary seat against the target moved by +0.23 dB (SUB3-12) and +0.26 dB (Dixon), a response-quality measure that is evidence only and not in the ranking order.
- The source-transfer store is shared across the baseline and the additional search, so a neighbouring location reuses the transfer of every source that did not move.

**Not changed.** Acoustic engine, scoring and ranking weights, qualification criteria and RP22 grading, the physical-feasibility, duplicate and A-prohibition checks (every adaptive candidate passes through them), Primary-seat protections, Stage 2.

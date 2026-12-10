# ADI Stage B close-out report

Scope: automatic bass calculation, automatic electronic (calibration-only) optimisation and automatic P14 target sweep arming. No acoustic maths, thresholds, ranking or grading convention was changed. No Production data was touched. Nothing was published.

## 1. Lifecycle fix (automatic electronic optimisation)

Defect: the one-run claim was recorded when the effect fired, before the start timer ran. Unmounting or navigating inside that 50 ms window, or a run that was interrupted, left the design permanently recorded as "already run".

Fix (`automaticElectronicOptimisation.js`, wired in `OptimiseAndCalculate.jsx`): the claim is now a two-phase record.

| Event | Claim state | Repeated? |
| --- | --- | --- |
| Claimed, start pending or running | in flight | No (prevents duplicate work) |
| Workflow reaches its own `complete` outcome (including "no beneficial change") | completed | No |
| Unmount/navigation before start, interruption, error | released | Yes, once more (max 2 attempts, no endless loop) |
| Designer presses Cancel | declined | No |

The completed state is set only from the workflow store's own `complete` status after the run settles, never at start. Existing identity (design fingerprint + target), cancellation and recovery mechanisms are reused. Tests B13, B13a, B13b, B13c cover it.

## 2. Four-room acoustic validation

Script: `test/stage-b-engineering-validation.mjs <B|C> <2|4>`; output `experiments/stage-b-validation/room-*.json` (`rp22Report`). Fixed subwoofer and seat positions. Model SUB2-12, 1000 W. Objective: P14 minimum Level 2 (112 dB), P18 minimum basis. Candidates are the historical electronic variants replayed through the production decision (`resolveCalibrationAutoApply`, output/extension safety envelope, protected-seat check, production selection order). No new threshold or ranking policy was introduced.

Levels are RP22 performance levels (higher is better). P18 is the extension frequency with its level. P19 is the RSP variation; P20 is the per-seat variation (worst Primary / worst Secondary shown).

| Case | Original (Stage 2) | Final selected | Selected | Why |
| --- | --- | --- | --- | --- |
| Room B, 2 subs | P14 117.41 dB L4, headroom 5.41; P18 30.79 Hz L2; P19 1.15 dB L4; P20 Primary 7.08 (L1), Secondary 9.18 (L1) | Identical | Original retained | 4 evaluated: 1 held (trade-off larger than the improvement), 3 held (Primary seat regressed, 7.08 to 13.3-14.3 dB) |
| Room B, 4 subs | P14 120.33 dB L4, headroom 8.33; P18 26.23 Hz L2; P19 0.93 dB L4; P20 Primary 6.19 (L1), Secondary 18.77 (L1) | Identical | Original retained | 6 evaluated: 1 passed the decision but was refused by the output envelope (P14 headroom -0.49 dB); 5 held (Primary seat regressed) |
| Room C, 2 subs | P14 116.51 dB **L3**, headroom 4.51; P18 30.79 Hz L2; P19 0.93 dB L4; P20 Primary 12.64 (L1), Secondary 11.58 (L1) | P14 117.06 dB **L4**, headroom 5.06; P18 30.79 Hz L2; P19 1.11 dB L4; P20 Primary 11.63 (L1), Secondary 10.85 (L1) | `polarity-delay`: polarity and delay on source 2 (9 ms) | 4 evaluated: 3 accepted by the decision (P14 L3 to L4), 1 held (P19 regressed L4 to L2). Highest-ranked by the unchanged production order (worst-seat P20, then P19) was selected |
| Room C, 4 subs | P14 120.50 dB L4, headroom 8.50; P18 26.23 Hz L2; P19 1.02 dB L4; P20 Primary 12.64 (L1), Secondary 12.73 (L1) | P14 120.50 dB L4, headroom 8.50; P18 26.23 Hz L2; P19 0.79 dB L4; P20 Primary 10.96 (L1), Secondary 11.48 (L1) | `polarity-delay`: delays 0 / 10 / 3.5 / 15.5 ms | 4 evaluated: 1 accepted; 3 held (1 would have cost 3.7 dB of P14 headroom and a level) |

RP22 benefit:
- Room C, 2 subs: a genuine P14 level improvement (L3 to L4) with no regression in P18, P19, P20 level, Primary or Secondary seating, or headroom (headroom +0.55 dB).
- Room C, 4 subs: no level change; useful within-level improvement retained (P19 -0.23 dB, worst Primary P20 -1.68 dB, worst Secondary -1.25 dB) with P14 and headroom unchanged.
- Room B (both): no credible improvement; the original validated prediction was kept. Every candidate that helped a Secondary seat did so by regressing a Primary seat.
- The client objective (P14 minimum L2) was already met by the original prediction in all four cases and remains met. Optimisation did not change objective attainment.
- P20 is Level 1 before and after in every case. Electronic adjustment did not lift it, and no threshold was adjusted to suggest otherwise.
- Other parameters: an electronic adjustment changes no loudspeaker position, seat, RSP, product or crossover, so no other RP22 parameter is affected.

Observation, not a change: in Room C, 2 subs, `polarity-trim` also passed with a larger P14 headroom gain (+0.98 dB) but ranks behind `polarity-delay` under the existing production order. The ranking was deliberately left unchanged.

Evaluated candidates versus accepted results: every candidate listed is *evaluated*; only the one marked "Selected" is *accepted*. Per-candidate decisions, reasons and level changes are in `rp22Report.evaluatedCandidates`.

## 3. Calculation durations

Headless Node only. These are not browser, worker-thread or dealer-visible times.

| Case | Placement simulation | Baseline evaluation | Candidates (total) |
| --- | --- | --- | --- |
| B, 2 subs | 518 ms | 322 ms | 860 ms |
| B, 4 subs | 985 ms | 414 ms | 1817 ms |
| C, 2 subs | 818 ms | 448 ms | 939 ms |
| C, 4 subs | 1524 ms | 430 ms | 1293 ms |

Script wall time (about 35-37 s) is dominated by dev-server start-up and module loading, not the calculation.

## 4. Engineering limitations

- The results are realistically predicted commissioned performance, not measured performance.
- The EQ re-assessment is a rounding-sensitivity check on the published post-EQ prediction only. In all four cases the generated filter bank was empty, so the rounded-EQ rows are identical by construction and prove nothing. The reference re-assessment also differs from the authority P19 (0.009-0.5 dB), so these rows are indicative only.
- There is no validated filter bank or processor-specific capability model. Nothing here states that any specific processor can implement an EQ result.
- Existing headroom, output and protected-seat protections were preserved: they are what rejected the candidates above.
- No crossover integration improvement is claimed. Crossover was unchanged in every case.

## 5. Verification

Focused (node test runner, `--import ./test/_p14-cache-register.mjs`):

| Suite | Result |
| --- | --- |
| adi-stage-b-automatic-performance (initiation, electronic run, sweep arming, restore, stale-result refusal, new lifecycle B13a-c, fixed positions) | 19/19 |
| durable-bass-persistence, completed-plan-save, landed-plan-recovery, hydrated-engineering-projection | 19, 13, 12, 7: all pass |
| plan-design-compatibility, shared-recovery-proof, combined-electronic-auto-apply | 8, 19, 39: all pass |
| adi-stage-a-automatic-workflow, adi-recover-reacquire, p14-target-priority-order | all pass |
| share02r2, share02r3, adi-storage01-stage2-evidence | all pass |
| adi-calibration-handoff-parity | 10/12 (2 failures, previously recorded, unrelated) |
| p14-target-bank-stall-fix | 4/6 (2 failures, previously recorded, unrelated) |
| adi-arch01-recovery-identity | cannot load: `vitest` is not installed (previously recorded environment issue) |

Compilation: the changed app file was edited with exact-match replacements and imports were checked against the store's exports; the platform build runs at the end of the turn. A separate full build was not run here.

## 6. Outstanding hosted acceptance

Not verifiable headlessly:
1. Dealer-visible timing of the automatic calculation and electronic run in a hosted browser.
2. Navigating away and back during a hosted automatic run, to see the run recover once.
3. Cold reopen of a saved design in the hosted app: result restored, no automatic recalculation or optimisation.
4. Cancel during an automatic run: it is not repeated.

Stage B ends here. Stage C, alternative-model pre-calculation, movement tolerances, seating investigations and manual-button removal were not started.

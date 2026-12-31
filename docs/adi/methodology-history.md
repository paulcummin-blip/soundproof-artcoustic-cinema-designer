# ADI Methodology History

Accepted improvements only, newest first. Each entry states the rationale, the supporting evidence and the regression coverage. Proposed or unfinished changes do not belong here; they stay in the register as `confirmed_finding` or `outstanding_investigation`.

To add an entry: give it the next `M-nnn` id, link it from the register lesson(s) it resolves, and list the regression tests.

## M-021 · Recovery must not require a fictitious design change

16 December 2026 · HEALTH-19 · EP-25 · ADI-L028

Restore or assess the installed system without altering products, placement, tuning or access. Offer Update bass performance when automatic recovery stalls. Lifecycle requirement only. No change to acoustics, thresholds or grading. See [HEALTH-19](HEALTH-19.md), test/health19-recovery.test.mjs and test/completed-bass-authority-hydration.test.mjs.

## M-020 · Every processing state must have a resolution

16 December 2026 · HEALTH-19 · EP-24 · ADI-L027

Show progress only for genuine activity. Provide a bounded exit or a permitted action without terminating legitimate work. Lifecycle requirement only. No change to acoustics, thresholds or grading. See [HEALTH-19](HEALTH-19.md), test/health19-recovery.test.mjs and test/completed-bass-authority-hydration.test.mjs.

## M-019 · A pending calculation is not a completed calculation

16 December 2026 · HEALTH-19 · EP-23 · ADI-L026

Keep working identities separate from durable results. A fallback cannot confer authority or export permission on another target. Lifecycle requirement only. No change to acoustics, thresholds or grading. See [HEALTH-19](HEALTH-19.md), test/health19-recovery.test.mjs and test/completed-bass-authority-hydration.test.mjs.

## M-018 · Verified engineering must survive reopening

16 December 2026 · HEALTH-19 · EP-22 · ADI-L025

Reuse verified assessments only for the matching restored inputs and compatible methodology. Honour genuine below-minimum grades. Lifecycle requirement only. No change to acoustics, thresholds or grading. See [HEALTH-19](HEALTH-19.md), test/health19-recovery.test.mjs and test/completed-bass-authority-hydration.test.mjs.

## M-017 · Editing continuity

**15 December 2026 · HEALTH-18 · EP-21 · ADI-L024**

Temporary infrastructure unavailability must not unnecessarily interrupt the designer's work. Sound Proof must preserve user context and recoverable changes wherever safe, while maintaining authoritative access, editing and engineering protections.

A temporary read failure does not establish revocation. Keep the same view and suspend changes when authority is uncertain. A matching response must arrive before the verified expiry. Confirm the saved revision before resuming dependent work. Never convert a missing acknowledgement into a second blind write.

Evidence and test boundaries are in [HEALTH-18](HEALTH-18.md). See the controlled renewal, access loss and answer tests in `test/share02r6-renewal-recovery.test.mjs` and `test/health18-recovery.test.mjs`. This records the principle only. Commercial acceptance remains open.

## M-016 · Reopening and recovery

**15 December 2026 · HEALTH-17 · EP-20 · ADI-L023**

These are the governing principles. Commercial acceptance of the implementation remains open.

- Previously verified engineering must remain protected during temporary retrieval failures.
- A successfully saved design and its engineering assessment must remain correctly associated through editing, collaboration, account switching and reopening.
- Sound Proof must automatically resolve recoverable interruptions wherever safe, leaving the designer to concentrate on the cinema design.
- Technical diagnostic detail belongs in administrative tools. Dealer-facing communication should be concise, reassuring, accurate and actionable.

The Collaboration Test retained a publication for different seat positions and priorities. Compare both before showing Current. A failed lookup establishes neither absence nor a design change. Historical documents retain their original source. No change to RP22, optimisation or calibration.

Regression coverage includes `test/health17-shared-review.test.mjs` and `test/bass-reopen-verification.test.mjs`.

## M-015 · Acoustic symmetry and signal integrity

- **Accepted principle** 2026-12-13 · EP-18 · ADI-L021.
- **Evidence** The seven-listener fixture had joint Primary and Secondary limits. A single worst-seat identifier depended on order or round-off. The four-corner polarity pre-search could invert one member of each pair, cancel the centred RSP and reward its clipped or near-zero response as flat.
- **Correction** Report sorted co-limiters within numerical precision (1e-9 dB for attribution only). Keep the unrounded extrema and individual evidence. Only a unique limiting seat gets a singular ID. Reject pre-search sums unresolved over the entire band relative to their source pressures or the existing numerical floor. Preserve isolated nulls and resolved flat signals.
- **Validation** Check every independently calculated raw and paired-tuning sample, reverse sources and seats, compare assessments, tiers and advice, then deliberately break electronic symmetry. Check source scaling and cancellation before normalisation. Apply paired controls first in investigations and require independently verified benefit for any departure.
- **Scope** These checks do not change formal RP22 grading, the acoustic transfer model, thresholds, saved projects or priorities. The experimental joint placement search has no release approval under this entry.
- **Regression** `test/adi-acoustic-symmetry.test.mjs`, `test/primary-seating-guidance.test.mjs`, `test/p20-rsp-seat-symmetry.test.mjs`.

## M-014 · Primary seating guidance: priorities are the designer's, not an assessment lever

- **Accepted:** 2026-12-13
- **Lessons:** ADI-L020 (principle EP-17)
- **Root cause:** `primarySeatingGuidance.js` ranked Primary seats by mean predicted deviation from the RSP and suggested keeping only those not beyond the provisional limit in at least half of the arrangements. That reduced the assessed population rather than improving acoustic performance, and with no geometric awareness it could single out one seat of a symmetrical pair (Row 2, seats 2 and 3) on a difference of a fraction of a dB.
- **Correction:** the dealer-facing "Optimise your listening area" advisory and its suggested-seats advice are removed. `buildPrimarySeatingGuidance` returns null because the Stage 1 assessment evaluates no seating change, so no actionable improvement is demonstrated and nothing is displayed. `primarySeatDiagnostics` keeps the per-seat evidence for engineering use and recognises mirrored seat pairs (`mirroredSeatPairs`).
- **Evidence:** the reported design (Row 1 seat 2 and the Row 2 pair) with the pair 0.1 dB apart across the limit: the previous logic marked one seat of the pair limiting; the corrected module produces no guidance and reports the pair together.
- **Regression:** `test/primary-seating-guidance.test.mjs`, `test/seat-priority-default-helper.test.mjs`
- **Not changed:** the Primary seating helper, manual priority controls, the Review Primary seating navigation, the no-Primary-seats prompt, Stage 1 placement and qualification, raw acoustic evidence, thresholds, ranking, RP22 grading, Stage 2.

## M-013 · Practical placement judgement: concerns are weighed, and practical advice crosses suitability states

- **Accepted:** 2026-12-13 (preference version `adi-simpler-layout-6`, practical evidence `adi-practical-2`)
- **Lessons:** ADI-L019
- **Root cause:** a practical concern that was merely "material" (2 dB) automatically vetoed a measured improvement, so in Room C a 2.2 dB deeper shared depression at 46 Hz overrode a Primary-seat foundation improvement of about 9 dB. Separately, practical findings about an arrangement in a lower suitability state (test 13/12, four subwoofers) never reached the advice because the preference compares only the best state.
- **Correction:** `stage1PracticalJudgement.js` weighs each concern against the benefits it competes with as a partial order on seat priority, region, magnitude and bandwidth (no score or weighting). A concern vetoes only when defensibly more significant than every benefit; otherwise the measured improvement stands and the concern is stated (dealer line and Engineering Mode "Practical weighing" lines). `stage1PracticalAdvice.js` records, for arrangements in a lower state, the leading practical benefit and concern against the recommended arrangement; the ADI Design Advice states them in one concise sentence. Observation only.
- **Evidence:** `experiments/stage1-practical/report.mjs` (five frozen rooms), `advice1312.mjs` (test 13/12). Room C now keeps 2 subwoofers as the existing recommendation with the 46 Hz concern named; 13/12 advice names the four-subwoofer low-frequency consistency advantage and the upper-bass cancellation near 110 Hz. Every tier and verdict is identical with and without practical evidence.
- **Regression:** `test/stage1-practical-conflict.test.mjs`, `test/stage1-practical-evidence-1312.test.mjs`, `test/stage1-simpler-layout-preference.test.mjs`, `test/stage1-primary-response-quality.test.mjs`
- **Not changed:** raw response curves, evidence extraction, product independence, Primary-seat protection, the Schroeder reference, qualification criteria, thresholds, ranking, RP22 grading, Stage 2.

## M-012 · Stage 1 background calculation owned by the Room Designer lifecycle

- **Accepted:** 2026-12-13 (checkpoint 6b1eb33ebe21d51b2e684104, "ADI – Keep Stage 1 results when switching Plan and Split by resolving screen clearance before publication"; hosted browser acceptance approved by the owner)
- **Lessons:** ADI-L018
- **Root cause:** Stage 1 placement and absorption assessment were driven from components tied to the visible workspace view (the controls panel), and Stage 1 could start before screen clearance and the physics publication had settled. Switching Plan and Split therefore discarded or restarted results, or stored them under a fingerprint that later changed.
- **Correction:** the background owner moved to `PersistentBackgroundAnalysis.jsx` (with `AbsorptionAdviceBackgroundRunner.jsx`) in the Room Designer lifecycle; Stage 1 and the evaluated recommendations share one start delay tied to the physics publication state; screen clearance is resolved before publication. Stage 1 remains product-agnostic and runs from room and seating alone.
- **Browser acceptance evidence:** hosted browser acceptance approved by the owner on 2026-12-13. Captured logs and screenshots are not held in this repository.
- **Deferred observation:** React "maximum update depth" warnings were seen in the browser console. They caused no observable functional issue and are recorded as a deferred observation. No investigation is to start unless they produce an observable functional defect.
- **Not changed:** placement algorithm, candidate generation, ranking, qualification criteria, thresholds, RP22 grading, Stage 2.
- **Regression:** `test/adi-persistent-background-lifecycle.test.mjs`, `test/stage1-product-agnostic-background.test.mjs`
- **Workstream:** Stage 1 background calculation workstream closed on this entry, subject to publication of the checkpoint by the owner.

## M-011 · Abfuser data in ADI's acoustic treatment advice

- **Accepted:** 2026-12-13 (advisory only; no engine, cache, fingerprint or pricing change)
- **Lessons:** ADI-L017 (principle EP-14)
- **Change:** The concise ADI advice beneath the Absorption Coefficients panel now also (a) counts the design's included Abfusers in the absorption assessment at their net published 125 Hz absorption over the covered wall's existing coefficient (zero at the 0.30 default), (b) states that Abfusers absorb strongly only from 500 Hz and do not replace dedicated bass absorption whenever Abfusers are involved in advice, and (c) suggests the existing ADI Abfuser recommendation less the included quantity, for side-wall first reflections and the rear wall.
- **Rationale:** Abfuser data is existing product data. Using it keeps the advice honest about what the panel can and cannot do, and avoids double-counting absorption the dealer has already entered.
- **Evidence:** Published product data only (125 Hz 0.26, 250 Hz 0.32, 500 Hz 0.85, 1 to 4 kHz 0.95, 6 kHz 0.90).
- **Regression:** `test/adi-abfuser-treatment-advice.test.mjs`
- **Not changed:** acoustic calculations, the Abfuser recommendation and included-quantity authorities, the room's absorption coefficients, pricing, RP22 grading. No reverberation time or RP22 level (P21 is the designer's assumed level) is derived from treatment because the existing methodology does not.

## M-010 · Automatic absorption advice

- **Accepted:** 2026-12-13 (advice `adi-absorption-1`; advisory only, nothing is saved, no engine or cache version changes)
- **Lessons:** ADI-L016 (principle EP-13)
- **Change:** After the bass assessment completes, ADI runs a bounded, staged search for additional low-frequency absorption using the existing room-transfer simulation and the Stage 1 screening measures. Levels 0.20 to 0.50 in 0.10 steps above the current coefficient are tried: front wall, then rear wall, then (only while a broad Primary cancellation of at least 8 dB remains) side walls as a pair, ceiling and floor. A step is kept when it improves Primary response quality, broad Primary cancellation depth or Primary seating consistency by at least 2 dB without worsening any of them by 1 dB or more (the existing Stage 1 thresholds). Equivalent levels (within 0.25 dB) prefer the lower one. The advice is one sentence under the Absorption Coefficients panel; nothing is shown otherwise. It runs in a worker after a short settle and is cached for the session by the exact design identity, so it refreshes when the room, seating, subwoofers, tuning or absorption change and is never repeated for an unchanged design.
- **Rationale:** Absorption is a practical, physically credible acoustic lever that the dealer can act on, and ADI should consider it with the other levers without a new control, stage or methodology.
- **Evidence:** `experiments/absorption-advice/benchmark.mjs`; results in `docs/adi/absorption-advice-validation.md`. Five frozen benchmark rooms: five simulations each (baseline plus two levels on each of front and rear), 0.2 to 3.5 s in a single thread. Advice for one room only; no advice where nothing was worthwhile.
- **Regression:** `test/adi-absorption-advice.test.mjs`
- **Not changed:** the acoustic engine and its absorption model, scoring and ranking, qualification criteria, RP22 grading and fingerprints, the room's absorption coefficients and saved design, Stage 1 and Stage 2, the three-section Subwoofer Design workflow. The thresholds are the existing provisional Artcoustic preferences, not RP22 requirements.

## M-009 · Adaptive placement search: effort follows acoustic difficulty

- **Accepted:** 2026-12-12 (algorithm `stage1-placement-v11-adaptive-search`, adaptive search `adaptive-1`; placement caches written under v10 are not restored for a new search, applied designs, saved ADI plans, published engineering and reports are unaffected)
- **Lessons:** ADI-L015 (principle EP-12)
- **Change:** The coarse, fine and refinement search runs unchanged. Its own refined, qualified evidence then decides whether a small bounded additional search is worthwhile: no arrangement meets the provisional criteria (strong), the best arrangement has little seat-consistency margin, a broad Primary-seat cancellation, or the three most promising arrangements differ by more than 3 dB (moderate). Otherwise nothing more is calculated. The additional search tries wall positions next to the best arrangements (mirrored-pair and single-source moves), screens them at the discovery resolution, refines at most three per wave, and runs a further wave only when the refined evidence shows a gain of at least 0.25 dB over the baseline's best. Budgets: moderate 16 arrangements, one wave; strong 20 per wave, two waves, at most six refinements.
- **Live feedback:** the dealer sees a running count of genuine, completed, distinct arrangement evaluations with the phases "Evaluating subwoofer locations…", "Exploring additional locations…" and "Refining promising arrangements…". The final statement of the number of arrangements evaluated is unchanged and includes the additional ones.
- **Rationale:** Acoustic complexity, not room size, should determine engineering effort. A good result needs no extra calculation; a poor one justifies looking next to the best arrangements before concluding that nothing better exists.
- **Evidence:** `experiments/stage1-adaptive/compare.mjs`; results in `docs/adi/adaptive-search-validation.md`. Straightforward designs: no additional arrangements, no change in time. Challenging rooms: 6 to 20 additional arrangements, 15 to 40 percent more time, Primary seat response improved by 0.6 to 1.0 dB for a single source in four rooms, no gain found for two and four sources in the two hardest rooms.
- **Regression:** `test/stage1-adaptive-search.test.mjs`, `test/stage1-search-progress.test.mjs`
- **Later version (SEAT-10H, 27 December 2026):** `stage1-placement-v12-installed-geometry`. The same search places each source at the centre of a mounted cabinet at its installation height (existing heights kept; 800 mm front, 100 mm rear and side for new sources). Regression: `test/seat10h-installation.test.mjs`, `test/seat10h-height-consistency.test.mjs`.
- **UAT-06A (31 December 2026):** `stage1-placement-v13-lateral-recommendations`. Automatic Stage 1 two- and four-source searches now admit laterally mirrored arrangements only, before coarse/fine/adaptive evaluation; independent front/rear pairs and mounting heights remain. The new search identity refreshes old recommendation evidence without repositioning installed cabinets. No change to simulation, qualification or ranking.
- **Not changed:** the acoustic engine, scoring and ranking, qualification criteria, RP22 grading, Primary-seat protections, physical feasibility, duplicate prevention, Stage 2. The triggers are search-effort triggers only: they are not qualification criteria and not RP22 requirements.

## M-005 · Primary seat response quality distinguished from seating consistency

- **Accepted:** 2026-12-12 (`adi-simpler-layout-3`, which supersedes `adi-simpler-layout-2`; the qualification criteria stay `adi03-provisional-1`, the Stage 1 placement algorithm stays v10 and the Stage 1 cache stays v3, because no placement, candidate, qualification verdict or ranking input changed)
- **Lessons:** ADI-L008
- **Change:** Stage 1 qualification now also records, for every occupied seat, the seat's own deviation from the target after the same shared correction (the canonical P19 evaluator applied to the seat's own curve, 20-120 Hz), plus the worst Primary and worst Secondary seat. This is evidence only: qualification, ranking, tiers and RP22 grading never read it. The simpler-layout preference now credits three measures, in this order: worst Primary seat response quality (against the target), worst Primary seat consistency (vs the RSP) and worst Secondary seat consistency (vs the RSP), each at the retained provisional 2 dB. A gain on one Primary measure may not be bought with a Primary deterioration of 1 dB or more on the other, and a Secondary gain may not cost a Primary measure 1 dB or more. The RSP is still not a placement objective: an improvement visible only in the RSP's own figure, with no Primary seat sharing it, never earns a location.
- **Presentation:** the comparison table shows "Primary seat response" (worst Primary seat from the target) beside "Primary seating consistency", with no pass/fail limit. The dealer sentence names the benefit in plain language ("a noticeably closer match to the target bass response at the Primary seating"); the detailed analysis states the three measures and the 2 dB threshold. A discovery saved before this evidence existed shows no such row and is compared on the measures it carries.
- **Rationale:** A zero deviation from the RSP does not establish good response quality. P20 compares a seat with the RSP, so a Primary seat at the RSP always reads 0 dB. Consistency and quality are different engineering facts, and ADI must tell the dealer which one an additional location improves.
- **Reference case (single room, not a universal rule):** "test 12/12". Worst Primary seat vs the RSP: 0.03 dB for one, two and four sources. The same seat against the target: +/-4.59, +/-2.02 and +/-1.83 dB. Before: one subwoofer recommended. After: two (the second location earns 2.6 dB), four add 0.2 dB.
- **Evidence:** `experiments/stage1-primary-response/compare.mjs` (reproduces the saved fingerprint, then the figures)
- **Regression:** `test/stage1-primary-response-quality.test.mjs`, `test/stage1-simpler-layout-preference.test.mjs`
- **Not changed:** RP22 grading, thresholds, qualification criteria, ranking, the acoustic engine, Stage 2.

## M-008 · Response-quality screening includes the Primary listening positions

- **Accepted:** 2026-12-12 (joint crossover search `joint-crossover-v1`; no placement, qualification, ranking or RP22 input changed, so no cache version moves)
- **Lessons:** ADI-L014 (extends ADI-L012 and ADI-L013; principles EP-09, EP-10, EP-11)
- **Change:** The peak, cancellation and crossover-region evidence of M-007 is taken at every Primary seat as well as the RSP, from the per-seat combined responses the screening already calculates. Each measure is the worse of the RSP and the worst Primary seat, so an RSP improvement cannot conceal a poor Primary seat. A candidate is retained on a material (0.25 dB) gain in that combined evidence and is refused when any Primary seat's worst-case deviation, cancellation depth or crossover-region deviation worsens by more than 0.5 dB. Mean Primary-seat quality adds a 0.1 weight to the ranking. Secondary seats are not part of this evidence.
- **Unchanged:** candidate limits (1,400 screenings, at most three quality finalists), the confirmation pipeline with the parametric EQ pool, boost allowance and safety limits, the P19/P20 acceptance gate and per-seat protections, P14 headroom, physical validation and RP22 grading.
- **Rationale:** Primary seats are where clients sit. An RSP-only view could promote a candidate that helped the reference point at the expense of a listening position (EP-11).
- **Evidence:** Room D reference room run through the combined electronic optimisation (`scripts/runElectronicOptimisationRepresentative.mjs`): baseline P19 2.72 dB and P20 7.39 dB; best verified candidate P20 4.57 dB (improved by 2.82 dB) with P19 2.77 dB (within the 0.1 dB regression limit) and Primary seats at 2.43 / 0 / 2.54 dB against 2.06 / 0 / 2.06 dB (within the 0.5 dB protection); a second candidate improved both P19 (2.22 dB) and P20 (6.68 dB). Headless run time 67 s: 4 s transfer capture, 6 s baseline, about 3 s screening 565 candidates, 53 s canonical confirmation of 14 finalists (10 refused by the safety gate). One room, not a general result. Unit evidence in `test/adi-p19-shortlisting.test.mjs`.
- **Regression:** `test/adi-p19-shortlisting.test.mjs`, `test/adi-automatic-optimisation-principle.test.mjs`

## M-007 · Crossover shortlisting covers peaks, cancellations and the crossover region

- **Accepted:** 2026-12-12 (joint crossover search `joint-crossover-v1`; no placement, qualification, ranking or RP22 input changed, so no cache version moves)
- **Lessons:** ADI-L013 (extends ADI-L012; principles EP-09, EP-10, EP-11)
- **Change:** The response-quality screening of M-006 now separates the smoothed combined RSP response into its worst peak, its deepest cancellation and its worst deviation inside the crossover region (0.6 to 1.7 times the installed crossover, measured around the installed crossover so candidates compare like for like). A candidate is retained on a material (0.25 dB) gain in any of the three, provided no cancellation deepens by more than 0.25 dB and every seat protection holds (Primary 0.5 dB, Secondary 2 dB). Ranking adds a quarter-weight on cancellation depth and on crossover-region deviation, so acoustic summation (delay, phase, polarity, crossover frequency and slopes) ranks ahead of options that would need EQ to boost into a cancellation. One cancellation-led candidate is always kept among the at most three quality finalists. Parent selection and per-setting seeding use the same rule.
- **Unchanged:** every finalist still runs the full canonical confirmation (parametric EQ pool with its boost allowance and safety limits, P18, P19, P20), the acceptance gate (0.25 dB P19 or P20 improvement, 0.1 dB P19 regression limit), P14 headroom, physical validation, per-seat protections, the loudspeaker minimum crossover and the 12/24 dB/oct slopes. RP22 definitions and grading are unchanged. No new user control or explanation: worthwhile results join the existing ADI package.
- **Rationale:** a crossover cancellation is as much a response problem as a peak, and constructive summation is more robust than EQ (EP-09, EP-10, EP-11).
- **Evidence:** synthetic 100 Hz peak and cancellation cases in `test/adi-p19-shortlisting.test.mjs` (profile separation, crossover-region sensitivity, retention among ten better-consistency candidates, reserved cancellation slot, rejection of a peak fixed by deepening a cancellation, shallower-cancellation preference, Primary protection). Not yet measured on a captured real room.
- **Regression:** `test/adi-p19-shortlisting.test.mjs`, `test/adi-automatic-optimisation-principle.test.mjs`

## M-006 · Response-quality track in crossover shortlisting (P19-led candidates)

- **Accepted:** 2026-12-12 (joint crossover search `joint-crossover-v1`; no placement, qualification, ranking or RP22 input changed, so no cache version moves)
- **Lessons:** ADI-L009, ADI-L010, ADI-L011, ADI-L012
- **Change:** The crossover search screened and shortlisted candidates on seat-to-seat P20 only, so a crossover whose main benefit was a smoother RSP response (for example a reduced peak around 100 Hz) could be ranked out before canonical confirmation. Screening now also records a cheap RSP response-quality measure: the largest deviation of the 1/3-octave smoothed combined RSP response from the house-curve shape across the fixed assessment band, level removed. It is promotion evidence only, never a grade. A candidate is retained on this track when quality improves by at least 0.25 dB (the confirmation threshold) and no seat regresses by more than the confirmation limits (Primary 0.5 dB, Secondary 2 dB). Retained candidates are ranked by quality with a small weight on the worst Primary seat. The best quality start of each crossover setting is kept as a seed, one quality parent joins the joint search each pass (about 8% more screening), and at most three quality candidates join the existing finalists for confirmation.
- **Unchanged:** every finalist still runs the full canonical confirmation (parametric EQ pool, P18, P19, P20), the acceptance gate (0.25 dB P19 or P20 improvement, 0.1 dB P19 regression limit), P14 headroom, physical validation, per-seat protections and the 12/24 dB/oct and loudspeaker minimum crossover limits. RP22 definitions and grading are unchanged. No new user control.
- **Rationale:** ADI should not discard a useful crossover because its principal benefit is response quality rather than seating consistency (EP-09, EP-10).
- **Evidence:** synthetic 100 Hz peak case in `test/adi-p19-shortlisting.test.mjs`: the P20-only top eight excludes the peak-reducing candidate and the shortlist retains it. Not yet measured on a captured real room.
- **Regression:** `test/adi-p19-shortlisting.test.mjs`, `test/adi-automatic-optimisation-principle.test.mjs`

## M-004 · Preference for the simpler layout when acoustic performance is materially equivalent

- **Accepted:** 2026-12-12 (`adi-simpler-layout-2`, which supersedes `adi-simpler-layout-1` the same day; the Stage 1 placement algorithm stays v10 and the Stage 1 cache stays v3, because no placement, candidate, qualification or ranking input changed and the preference is derived at presentation, never persisted in the cache)
- **Lessons:** ADI-L003, ADI-L005
- **Change:** After the tiers are set, ADI compares the arrangements in the best qualification state (recommended, then Primary only, then further optimisation). Starting from the fewest locations, a more complex arrangement replaces the current preference only if it improves the worst individual Primary seat or the worst Secondary seat by at least 2 dB on unrounded evidence. Approved conditions (`adi-simpler-layout-2`): an RSP-only improvement never earns an additional location (the RSP still counts in the qualification state); a Secondary improvement never justifies a Primary deterioration of 1 dB or more (the "practically equivalent at the precision shown" band, provisional); the worst individual Primary seat stays protected; the RP22 qualification hierarchy is unchanged. No tier, rank, verdict, threshold or RP22 grade changes.
- **Presentation:** the dealer reads the conclusion in plain language ("ADI recommends 2 subwoofers. Four subwoofers offer no significant acoustic improvement in this room."), with a worthwhile benefit explained in client-friendly terms and no figures. The measures, improvements, the 2 dB threshold and the reason a location was not earned are in the Detailed acoustic analysis, and the full preference record is part of the recommendation evidence kept for Engineering Review. The summary no longer repeats the metric-by-metric differences the comparison table shows, and states nothing about per-seating-group state beyond the conclusion, so a future seating assessment can carry that without duplication.
- **Rationale:** An extra location must earn its place through meaningful acoustic improvement, not a marginal numerical difference or added output. There is no fixed quantity penalty, a simpler layout is never preferred over one in a better state (so Primary seating and RP22 qualification come first), and four or more locations stay recommendable when they earn their place. The 2 dB threshold is a provisional Artcoustic preference, not an RP22 requirement. It matches the difference the assessment summary already names, and sits within normal prediction uncertainty at a seat.
- **First reference case (single room, not a universal rule):** in the 4.4 x 6 x 2.4 m, one-row test room, four closely grouped sources produced a level-normalised response within 0.1 dB of two sources. The recommended four-source arrangement improved no measure (P19 +/-2.66 vs +/-2.47 dB, Primary P20 0.91 vs 0.82 dB, Secondary P20 4.34 vs 3.58 dB). Source count gave no meaningful benefit there. It is evidence for this room only.
- **Evidence:** `experiments/stage1-four-vs-two/rerun.mjs`, `compare.mjs`
- **Regression:** `test/stage1-simpler-layout-preference.test.mjs`, `test/adi07-stage1-presentation.test.mjs`; ranking invariance in `test/adi04-acoustic-ranking-policy.test.mjs`
- **Also recorded:** the two Primary-led architecture guards were updated for the dealer-authority implementation (the dealer recommendation hook is a named third importer, and the pure bridge's own imports are pinned), and Rooms B and C are now permanent regression tests (`test/primary-led-benchmark-rooms-bc.test.mjs`).

## M-001 · Stage 1 buildable, level-independent placement

- **Accepted:** 2026-12-11 (algorithm `stage1-placement-v10-buildable-level-independent`)
- **Lessons:** ADI-L001, ADI-L002
- **Change:** Stage 1 offers only layouts that SUB3-12 cabinets (600 x 255 mm) can actually be built in the room, and ranks placements without the absolute RSP transfer level.
- **Rationale:** The earlier search recommended a four-on-one-wall row with overlapping cabinets, and a level-based tie-break favoured more sources by output alone. Physical feasibility is a prerequisite, and level is a Stage 2 matter.
- **Evidence:** `experiments/stage1-four-vs-two/rerun.mjs` and `compare.mjs`. After the change every finalist, refinement and recommendation is buildable, and the four-on-one-wall layout (6 dB higher in absolute level) is ranked purely on acoustic merit.
- **Regression:** `test/stage1-physical-feasibility.test.mjs`, `test/stage1-added-coverage.test.mjs`, `test/stage1-ranking-transitivity-and-placement-defects.test.mjs`
- **Not changed:** RP22 grading, thresholds, Stage 2, Primary-led methodology.

## M-002 · Primary seat protection (recorded retrospectively)

- **Recorded:** 2026-12-12 (change predates this register)
- **Lessons:** ADI-L004
- **Change:** Seat priority is a descriptive Primary/Secondary classification. Secondary seats stay evaluable, Primary seats are protected individually, and the Primary-led selection is the dealer-facing recommendation for its quantity.
- **Evidence:** the decisions recorded as PRIMARY-LED-AUTHORITY-DECOUPLING and seat-priority authority.
- **Regression:** `test/primary-led-dealer-authority.test.mjs`, `test/primary-led-methodology.test.mjs`, `test/primary-led-benchmark-rooms-bc.test.mjs`, `test/primary-seating-guidance.test.mjs`
- **Guards (updated 2026-12-12):** the status constant now lives in the pure constants module, so the dealer-authority bridge imports no store. The importer guard names the dealer recommendation hook as a deliberate importer and pins what it and the bridge may import. The Room response, preview and background assessment remain barred.

## M-003 · Broad Primary-null markers (recorded retrospectively)

- **Recorded:** 2026-12-12 (change predates this register)
- **Lessons:** ADI-L006
- **Change:** The Stage 1 graph marks broad Primary cancellations (minimum 10 Hz bandwidth, severity at 15 dB). Narrow dips and Secondary-only nulls are not marked.
- **Regression:** `test/stage1-primary-null-markers.test.mjs`, `test/stage1-response-graph-presentation.test.mjs`

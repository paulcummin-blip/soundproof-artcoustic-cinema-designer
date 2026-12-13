# ADI Engineering Principles

Version-controlled. Read this before changing any ADI placement, ranking, qualification or recommendation behaviour.
Every principle below traces to a lesson in `engineering-knowledge-register.json`. A principle is only as settled as its register status: where the register says a lesson is a confirmed finding or an outstanding investigation, it is **not** yet an accepted rule.

Related, deliberately separate: **ADI Design Knowledge** (`manageAdiDesignKnowledge`) records *design rationale* captured from dealers' answers. This document records *engineering method*. They are never merged.

## Governing rules

These come from the permanent Sound Proof development instructions and are not restated or weakened here.

1. Physical plausibility, REW agreement, RP22 intent and professional credibility take precedence over mathematical perfection.
2. Recommendations follow acoustic evidence only. Never subwoofer quantity, price, budget or commercial value.
3. Formal RP22 requirements, Artcoustic recommendations, provisional criteria, predictions and measurements are always kept distinct.
4. No acoustic calculation, optimisation algorithm, threshold or RP22 method changes without explicit approval and a documented justification.

## Principles

| ID | Principle | Register lesson |
|---|---|---|
| EP-01 | Physical feasibility is a prerequisite for acoustic recommendation. A layout that cannot be built is never ranked, recommended or drawn. Stage 1 uses the SUB3-12 footprint (600 x 255 mm) as the reference. | ADI-L001 |
| EP-02 | Placement and SPL capability are separate decisions. Stage 1 ranks placement on acoustic utility, independent of output level. Product capability belongs to Stage 2. | ADI-L002 |
| EP-03 | Additional subwoofer locations must provide meaningful acoustic benefit: at least 2 dB on the worst Primary seat or the worst Secondary seat (provisional Artcoustic preference, not RP22). An RSP-only gain never justifies one, and a Secondary gain never justifies a material Primary deterioration. Four or more locations stay recommendable when they earn their place. | ADI-L003 |
| EP-04 | Primary seating takes precedence. Individual Primary seats are protected, not only their average. Secondary seats are assessed but never override Primary. | ADI-L004 |
| EP-05 | Where extra complexity gives no worthwhile acoustic benefit, prefer the simpler installation, stated as an engineering difference and not a commercial judgement. It never overrides a better qualification state and has no fixed quantity penalty. | ADI-L005 |
| EP-06 | Highlight broad, commercially significant cancellations. Do not mark narrow theoretical dips. | ADI-L006 |
| EP-07 | Credibility over perfection: once a result is physically plausible, agrees broadly with REW, fits RP22 intent and can be presented to a client, treat it as resolved. | ADI-L007 |
| EP-08 | Response quality and seating consistency are different facts. A Primary seat's own response against the target is never inferred from its deviation from the RSP: a seat at the RSP is 0 dB from it whatever its response looks like. ADI credits an additional location for the worst Primary seat's response quality, the worst Primary seat's consistency or the worst Secondary seat's consistency (provisional 2 dB), never for the RSP alone, and never at a Primary deterioration of 1 dB or more. | ADI-L008 |
| EP-09 | **Automatic acoustic optimisation.** ADI automatically evaluates and uses every physically achievable, acoustically valid adjustment that can meaningfully improve system performance and the applicable RP22 parameters: crossover frequency, high-pass and low-pass slopes, subwoofer delay, gain, polarity, phase and parametric EQ, where supported. They are engineering variables of one optimisation, not designer decisions. 100 Hz remains the initial crossover; alternatives respect the selected loudspeakers and realistic processor settings. Candidates are judged on the combined speaker and subwoofer response, Primary response quality and consistency first, every Primary seat protected, headroom and product limits respected. A score gain with no credible acoustic benefit is rejected. Worthwhile settings join the single recommended package accepted through the existing Apply workflow, and are kept in the engineering evidence for the installer. Crossover filtering is never used to improve LFE extension, output capability or any unrelated assessment, and no RP22 definition changes. | ADI-L009 |
| EP-10 | **Practical prediction.** Sound Proof is a predictive design tool, not a replacement for on-site calibration. ADI uses every realistic adjustment the existing engine supports (crossover, slopes, delay, gain, polarity, phase and parametric EQ) wherever the combined response shows a credible benefit, for example a crossover change that reduces a significant peak around 100 Hz. Predictions must be sensible and physically plausible, not a perfect replica of the installation. Useful improvements are not held back for measured loudspeaker phase data, processor profiles or frequency-dependent headroom models. Product limits, EQ safety limits, Primary-seat protections and formal RP22 definitions still apply. Worthwhile adjustments join the one optimisation package without a per-adjustment explanation, and the settings are retained for commissioning and technical reference. | ADI-L011 |
| EP-11 | **Peaks and cancellations, summation before EQ.** ADI judges the combined speaker and subwoofer response for broad peaks and broad cancellations alike, particularly around the crossover, at the RSP and at every Primary listening position, using the worse of the two so an RSP improvement can never conceal poor Primary-seat performance (Secondary seats are not part of this evidence). Response quality is judged as well as seating consistency. Where the loudspeakers and subwoofers both have usable response, a crossover-region cancellation is first addressed by constructive summation (delay, phase, polarity, crossover frequency and slopes). EQ is the last tool: it is never relied on to boost into a deep cancellation, and the existing boost allowance and EQ safety limits still apply. A candidate is not discarded merely because it improves response quality rather than seating consistency, but it must never deepen a cancellation or break a Primary or Secondary seat protection. Worthwhile results join the one ADI package with no extra control or explanation. Screening is promotion evidence only: every finalist is confirmed by the canonical pipeline, and formal RP22 definitions are unchanged. | ADI-L013, ADI-L014 |
| EP-12 | **Adaptive placement search.** Acoustic complexity, not room size or subwoofer quantity, determines engineering effort. The efficient coarse search is the dependable baseline and always runs. A bounded additional search is added only when the baseline's own refined evidence shows that worthwhile improvement may remain: no arrangement meeting the provisional criteria, poor Primary-seat response quality or broad Primary cancellation, poor seating consistency, or substantial differences between the promising arrangements. It explores additional wall positions next to the best arrangements, refines only the promising ones, and stops as soon as the refined evidence shows no meaningful gain. Where initial results are good, nothing more is calculated. Every additional arrangement passes the existing feasibility, duplicate and A-prohibition checks; scoring, Primary-seat protections and formal RP22 grading are unchanged. The trigger levels govern effort only and are never presented as RP22 or qualification criteria. The live count shown to the dealer is of genuine, distinct, completed evaluations only: never simulated, inflated or turned into a percentage. | ADI-L015 |
| EP-13 | **Absorption advice.** Room absorption is one more automatic ADI engineering lever. Once the bass assessment is complete, ADI tests additional low-frequency absorption on the room surfaces with the existing room-transfer simulation, starting from the room's current coefficients (0.30 for a new room): front wall first, then rear wall, then side walls, ceiling and floor only where a broad Primary cancellation remains. It tries only the levels 0.20 to 0.50 (step 0.10) above the current coefficient and judges them on Primary response quality, broad Primary cancellations and Primary seating consistency, with the existing provisional thresholds (2 dB to earn a recommendation, no Primary deterioration of 1 dB or more). An RSP-only gain never earns advice. The result is a short advisory sentence beneath the Absorption Coefficients panel, shown whether the panel is open or closed, and nothing is shown when no improvement is worthwhile. It is hypothetical: it never changes the room's coefficients, the saved design, a fingerprint or a formal RP22 rating, and it is never presented as an RP22 requirement or an RP22 improvement. | ADI-L016 |

## Known modelling limits of EP-09

These practical limits are recorded in the register as a `confirmed_finding`. They are refinements, not prerequisites (EP-10): ADI uses its adjustments today and does not wait for them. Do not describe an improvement as supported where one of them applies.

- **ADI-L010:** ordinary bass assessment is subwoofer-only; the combined response is built inside the ADI run and only P19 and P20 are assessed on it. The speaker roll-off is an approximation, not measured. There is no speaker-channel delay variable, no frequency-dependent main-speaker headroom model and no per-processor profile. Parametric EQ is applied to every confirmed finalist by the canonical EQ pool, not varied inside the crossover search. The independent LFE low-pass is kept separate. Finalist screening previously ranked on P20 only; **ADI-L012** (M-006) corrected this by adding a cheap RSP response-quality track, so a P19-led crossover gain is retained for full confirmation.

## Development requirement

When an ADI investigation confirms a weakness, completing that work includes all four of:

1. a register entry (lesson and status);
2. supporting evidence (Engineering Review set keys where a captured set exists, otherwise a named experiment, test or document);
3. the accepted correction, with a methodology history entry;
4. permanent regression coverage, an automated test that fails if the weakness returns.

Do not mark an entry `accepted_correction` until the correction is implemented and its regression test exists and passes. Unfinished work stays `confirmed_finding` or `outstanding_investigation`.

`test/adi-engineering-register.test.mjs` enforces the structure, including that the current Stage 1 algorithm version appears in the methodology history.

## Reserved for later (not implemented)

- REW measurement feedback: measurements will be recorded as evidence labelled separately from electronic-optimisation results. No field, storage or workflow exists yet.
- Read-only AnDI access to this register and to Engineering Review. No endpoint or agent exists yet.
- Nothing here changes methodology automatically. Every methodology change is proposed, reviewed and accepted by a person.

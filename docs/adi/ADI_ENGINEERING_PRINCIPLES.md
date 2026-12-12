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

## Known modelling limits of EP-09

The principle is permanent; the model behind it is not yet complete. These limits are recorded in the register as a `confirmed_finding` and are not accepted rules. Do not describe an improvement as supported where one of them applies.

- **ADI-L010:** ordinary bass assessment is subwoofer-only; the combined response is built inside the ADI run and only P19 and P20 are assessed on it. The speaker roll-off is an approximation, not measured. There is no speaker-channel delay variable, no frequency-dependent main-speaker headroom model, no parametric EQ in the joint crossover search and no per-processor capability profile. The independent LFE low-pass is kept separate. The crossover-region wording needs reconciling with the joint search.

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

# ADI engineering learning framework

Lightweight, version-controlled, no database, no scheduled jobs, no AI calls.

| File | Purpose |
|---|---|
| `ADI_ENGINEERING_PRINCIPLES.md` | The principles ADI development must respect. Read first. |
| `engineering-knowledge-register.json` | Lessons, their status, evidence, methodology links and regression tests. |
| `methodology-history.md` | Accepted improvements, with rationale, evidence and regression coverage. |
| `../../test/adi-engineering-register.test.mjs` | Keeps the three above consistent. |

**Reference case library:** Engineering Review (`EngineeringReviewSet` / `EngineeringReviewEvidence`, via the `engineeringReview` function). A lesson links to a captured case with `engineering_review_refs: [{ "set_key": "..." }]`. Never copy review payloads here. At the time of writing no review sets exist, so lessons cite experiments and tests.

**Client Proposal writing:** the permanent editorial principles are in `PROPOSAL_EDITORIAL_PRINCIPLES.md`. Read it before changing any proposal writer instruction.

**Application-wide requirements:** typography, pagination, drawings, numerical presentation, System Health, document integrity and change control are recorded in `../SOUND_PROOF_PERMANENT_REQUIREMENTS.md`. Read it before changing any document surface. `../../test/permanent-requirements-guard.test.mjs` keeps the checkable parts of it honest.

**Kept separate:** ADI Design Knowledge (`manageAdiDesignKnowledge`) is design rationale, not engineering method.

**When you confirm a weakness:** add a register entry, a methodology entry once the correction is accepted, and a regression test, then run `node --test test/adi-engineering-register.test.mjs`.

**When you change the Stage 1 placement algorithm version:** record it in `methodology-history.md`. The test fails otherwise.

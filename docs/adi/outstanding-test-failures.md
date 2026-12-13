# Outstanding test failures (recorded separately from methodology)

These are not part of lesson ADI-L019 / EP-16 / M-013 and are not accepted or dismissed by it.

## Refinement-pool test failures

- **Where:** `test/adi01-recommendation-evidence.test.mjs`, the refinement-pool size checks (reported failing for the 3.6 x 5.2 m and 4.5 x 6 m rooms; the third room did not complete). On 2026-12-13 a re-run did not finish within 200 s.
- **Status:** SUSPECTED, not confirmed. Independence from the practical placement judgement change is *plausible*, because the failing checks run inside the Stage 1 search, before any module changed by M-013 (`stage1PracticalJudgement.js`, `stage1PracticalAdvice.js`, `stage1AssessmentSummary.js`, `stage1PreferenceExplanation.js`, `stage1SimplerLayoutPreference.js`).
- **Not verified:** the test was not run against the previous implementation (the sandbox does not allow stashing or checking out the earlier files), so independence is **missing evidence, not proof**.
- **Next test:** run the same suite on the previous published checkpoint, or with the M-013 files temporarily reverted, and compare. Until then do not describe the failure as caused or not caused by M-013.
- **Scope:** no methodology, threshold, search or ranking change is proposed here.

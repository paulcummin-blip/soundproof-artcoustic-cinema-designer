# REPORT-08E — completion record

Published output assessment: the equalisation allowance stated as engineering fact,
never as spare playback headroom.

Status: implemented, documented and regression-guarded. Rendered PDF acceptance and
visual acceptance of the next complete Technical Report remain outstanding.

---

## 1. Restorable checkpoint and source revision

| Item | Value |
|---|---|
| Source revision | `2a547a999ca4b6ea0b96df724234d41a71a82dc9` |
| Commit subject | Refine equalisation terminology and project-aware bass capability reporting |
| Branch | `main` |
| Working tree at that revision | clean — every REPORT-08E code, documentation and regression change is contained in it |
| Restore | `git checkout 2a547a9` |

Nothing outside the repository is required to restore this checkpoint. No data
migration, no stored-record change, no engineering fingerprint change and no
published or issued document change accompanies it.

The close-out material added after that revision is documentation only: this record,
the ADI-LANG-012 outstanding requirement in section 15 of `docs/ADI_KNOWLEDGE.md`
with its revision-history row (ADI-KNOW-05A), and the README pointer to both. None of
it is read by any engine, writer, selector or renderer. The immediately following
revision on `main` therefore carries close-out documentation only: restoring
`2a547a9` restores the complete REPORT-08E implementation, and restoring the later
revision restores it with this record beside it.

### Files in the checkpoint

| File | Change |
|---|---|
| `base44/shared/adiLanguage/adiKnowledge.js` | K-A07-05 restated as the positive principle; its relevance narrowed to `published_output_assessment` |
| `base44/shared/adiLanguage/adiLanguageIdentity.js` | One permanent factual protection added to the principles block |
| `base44/shared/adiLanguage/adiLanguageLessons.js` | ADI-LANG-030 signals narrowed to `published_output_assessment` |
| `base44/shared/adiLanguage/projectRelevance.js` | `published_output_assessment` signal, read from the published P14 target and capability pair |
| `docs/ADI_KNOWLEDGE.md` | K-A07-05 and selection gating recorded; revision history |
| `docs/ADI_LANGUAGE.md` | Permanent protection recorded |
| `docs/SOUND_PROOF_PERMANENT_REQUIREMENTS.md` | Permanent requirements updated |
| `README.md` | REPORT-08E guidance |
| `test/report08e-equalisation-allowance.test.mjs` | New regression suite, six tests |
| `test/adi-lang01b-project-aware-selection.test.mjs` | Permanent-block length bound raised by exactly the added protection |
| `test/fixtures/adiSelectionFixtures.mjs` | Fixture facts extended for the published pair |
| `test/permanent-requirements-guard.test.mjs` | Guard coverage for the updated register |

---

## 2. Presentation corrections

**P14.** The selected output target and the predicted post-equalisation capability
are published and labelled as two distinct values. The capability is the assessed
result after the equalisation this room needs and the safety margin have been
deducted, and it is never presented as output available at the extension frequency.

**P18.** Predicted low-frequency extension in Hz, its −3 dB assessment reference and
the achieved RP22 performance level are stated as separate facts. A supporting
minimum or recommended grading basis is context, never a substitute for the achieved
result.

**Shared presentation authority.** The Visual and Technical reports consume one
restrained three-column engineering assessment for P14 and P18, replacing interactive
control graphics. Compact grading pill geometry is the single printed authority, so
both reports present identical dimensions and typography. No grade, value, scope or
rounding authority changed.

**Subwoofer specification presentation.** Deployment displays support mixed models
and flexible counts without assuming a symmetric arrangement, and the print report
carries the subwoofer system statement. Capability already spent in correction is
never described as capacity the customer still holds.

---

## 3. Consumption

**Permanent protection.** Every writing request, in both documents and for every
fixture, carries the universal factual protection in the ADI Language principles
block. It forbids a reading and asks no writer to raise subwoofers, equalisation or
output at all, so it does not depend on selection succeeding.

**K-A07-05.** Offered only where the Parameter 14 evidence published both the
selected target and the post-equalisation capability. Proven to reach the assembled
prompt for both writers on that evidence, and proven absent — record, lesson and
explanation alike — on designs that own a subwoofer but published no such pair.

**ADI-LANG-030.** Remains a conditional lesson gated by `published_output_assessment`
and is never made permanent. On the evidence-rich fixtures it does not win one of the
three lesson positions, so the positive explanation reaching the writer comes from
K-A07-05, whose knowledge budget is separate from the lesson ceiling. This is the same
ceiling constraint recorded as an outstanding requirement for ADI-KNOW-03, not a
REPORT-08E regression.

---

## 4. Verification

Production build: completed successfully, 63 assets, approximately 20 MB.

| Suite | Result |
|---|---|
| `test/report08e-equalisation-allowance.test.mjs` | 6 of 6 pass |
| `test/adi-knowledge-writers.test.mjs` | pass |
| `test/adi-lang01-language-authority.test.mjs` | pass |
| `test/adi-lang01b-product-and-evidence-relevance.test.mjs` | pass |
| `test/adi-lang01b-customer-brief-influence.test.mjs` | pass |
| `test/permanent-requirements-guard.test.mjs` | 11 of 11 pass; exactly 16 register sections, each naming its enforcing authority |
| `test/proposal-writer-prompt-version.test.mjs` | pass |
| `src/test/report07b3-p18-presentation.test.mjs` | all assertions pass |
| `src/test/report07-p18-result-box.test.mjs` | all assertions pass |
| `src/test/report-p18-p19-p20-acceptance.test.mjs` | 13 of 13 pass |
| Twelve report, pagination and typography suites (07, 07b2, 08a, 08c, 05b, 05b1, 04b, 04b1, technical-report-pagination, technical-report-brand-typography) | 14 of 14 assertions pass, 0 failures |
| Client Proposal and Technical Report paths (wider writer and evidence suites) | 128 pass, 7 fail — all pre-existing, see section 5 |

Narrative preservation: the writer prompt version is unchanged, P18 presentation
assertions pass, and the equalisation suite proves selection is deterministic and does
not mutate the writer input.

---

## 5. Confirmed pre-existing failures

Present before this work and in files this work did not modify. None of their code
reads the editorial layer.

| Suite | Failure | Cause |
|---|---|---|
| `test/proposal-writer-contract.test.mjs` | 4 assertions (input carries…, A., D., H.) | `appendix_notes` field retired; the contract fixture still expects it |
| `test/proposal-writer-12-acceptance.test.mjs` | 3 assertions (Marquee wording and two live-draft fingerprints) | fixture fingerprints captured before a later wording change |
| `test/adi-lang01b-project-aware-selection.test.mjs` | 1 assertion, "never infers exceptional results from modest evidence" (fixture F) | ADI-LANG-012 ranks fourth of twenty-three against the three-lesson ceiling — recorded as an outstanding requirement for ADI-KNOW-03 |

---

## 6. Unverified suites

These cannot execute in this environment and are unverified, not passed:

- `test/adi-arch01-recovery-identity.test.mjs` — the test runner package is not installed.
- The suite that imports a JSON module under a rule this runtime does not apply.

---

## 7. Outstanding acceptance

- Rendered PDF acceptance of a complete Technical Report on the current build: not yet
  performed. Source-level and component-level verification cannot substitute for it.
- Visual acceptance in the preview: not yet performed.
- Both are the only remaining acceptance steps. No implementation work is outstanding
  unless a regression is identified.

---

## 8. Deliberately not changed

Engineering calculations, optimisation algorithms, RP22 thresholds, grading and
rounding authorities, engineering fingerprints, the three-lesson ceiling and its
character budgets, lesson scores and signals other than ADI-LANG-030's single
condition, published results, issued documents and their stored narratives, and the
document generation stages.

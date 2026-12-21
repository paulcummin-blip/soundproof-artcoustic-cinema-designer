# ADI-KNOW-03 — completion record

Authority version `adi-language-2026-12-21.10`. ADI-KNOW-03 is complete. ADI-LANG-02
has not been started. Nothing was published.

---

## 1. The six newly activated knowledge records

| Record | Title | Class | Source publication | Offered when |
|---|---|---|---|---|
| K-A02-02 | A nearby subwoofer and the picture | K4 | SCR p. 3 | the design records a subwoofer against the screen |
| K-A02-03 | Objects are not cabinets | K4 | SPA p. 3 | the design carries more channels than independent positions |
| K-A04-04 | Electronics after layout | K4 | SPA p. 5 | additional equipment is part of the design |
| K-A06-02 | Coverage is not measured tone | K1 | USE pp. 3, 7 | loudspeaker groups differ in model or size |
| K-A08-04 | Independent outputs and routing | K4 | BAS p. 4 | more than one subwoofer and a front/rear arrangement |
| K-B09-01 | Dialogue is the foundation | K1 | ART p. 3; DIA p. 2 | the brief records shared family use |

Executable catalogue: forty-nine to fifty-five. Each record states one principle, names
its source and its qualifying signals, and is covered by a test that shows it reaching
an assembled prompt. None states a project result and none claims an outcome.

## 2. The remaining inactive records

Thirty-two documented records stay inactive, each for a recorded reason.

| Category | Count | Reason |
|---|---|---|
| Duplicate of an approved lesson | 13 | The guidance is already delivered by an approved editorial lesson, so activating the record would duplicate it and compete for the same specialist position. |
| Project-specific evidence (K5) | 8 | Required evidence relationships for one design, never generalised. |
| Withheld or excluded claim | 5 | Each needs evidence that does not exist here, or would establish a comparison the sources do not support. |
| Structure only (product families) | 5 | Family structure with no characteristic asserted; product identity is read from the catalogue authority. |
| Workflow material | 1 | Internal process, never customer knowledge. |

No approved, fact-gated, non-duplicate record remains inactive. The activation is finite
and reconciled record by record against the master reference.

## 3. The three new editorial lessons

**ADI-LANG-033 — One bounded analogy, and no more** (subject 06).
*Principle:* an analogy is a way in, not an explanation; the design is the explanation.
*Lesson:* a familiar comparison can carry one property of a design decision and must stop
there. The Education Library compares distribution with light to explain where sound is
directed, and never uses the comparison to say anything about output, frequency or tonal
character. Choose the one property it genuinely explains, state it, and return to the
design. Never let a comparison become an acoustic model, extend it to a second property,
or stand in place of the assessed result.

**ADI-LANG-034 — One decision protecting another** (subject 13).
*Principle:* a considered cinema is one where the parts were thought about together.
*Lesson:* where the design records one decision taken to protect another part of the
cinema, say so: the depth reserved behind the screen, the bass positions kept clear of
the fabric, the mounting chosen so the aim survives the finishes. It shows two
disciplines considered together rather than equipment listed. State only the decision the
record carries, explain what it protects in the customer's terms, and claim no immunity
from a physical effect and no result the evidence does not state.

**ADI-LANG-035 — Know when the detail adds nothing** (subject 14).
*Principle:* a detail the customer cannot use makes the cinema sound smaller, not more
considered.
*Lesson:* a technical detail earns its place only when it changes what the customer
understands or expects to hear. Where the design records a setting, filter, construction
or measurement that makes no difference to the experience being described, leave it out
rather than proving it was considered. Keep the detail that explains the decision and drop
the detail that only demonstrates the work. This is a judgement about the copy, never
permission to omit a material shortfall or an agreed requirement.

## 4. One cinema, two documents

Cinema G, both writers, the actual assembled selections.

| | Client Proposal | Technical Report Design Intent |
|---|---|---|
| Subjects led with | dialogue clarity | dialogue clarity, product selection, bass consistency |
| Knowledge sent | K-A01-03, K-A02-01, K-A04-02, K-B02-02 | K-A01-03, K-A02-01, K-A08-01, K-B04-02 |
| Lessons sent | ADI-LANG-024, 027, 009 | ADI-LANG-024, 027, 001 |

The proposal explains how voices reach the seats and stay with the face on screen, and
stops there. The report explains the same dialogue question and adds why these models suit
this room and what consistent bass across the seats means here, because a professional
reader is being asked to accept the engineering. Neither document mentions the other.

## 5. Before and after

Eight cinemas, both documents, measured against the same prompts built from the previous
authority.

| | Before | After |
|---|---|---|
| Executable knowledge records | 49 | 55 |
| Approved lessons | 32 | 35 |
| Selections whose content changed | — | 7 of 16 |
| Knowledge records gained | — | 6 |
| Lessons gained | — | 3 |
| Editorial block | 215,523 chars total | 224,732 chars total (5.3 % of prompt) |
| Whole prompt growth | — | 0.15 % to 0.42 % (one case −0.05 %) |

No provider call, generation stage, output section or stored field is added.

## 6. The brief changes the emphasis, never the cinema

Cinema C, identical specification, two briefs.

| Brief | Subjects led with | Lessons |
|---|---|---|
| Dialogue difficulty in the previous room | dialogue clarity, product selection | ADI-LANG-027, 024, 005 |
| The cinema must disappear into the interior | architectural integration | ADI-LANG-027, 032, 013 |

Same room, same products, same evidence. Only the customer's stated priority changed, and
the emphasis followed it. A design that states no priority receives the subjects its own
evidence supports and no architectural guidance.

## 7. Build, regression and checkpoint

Regression, executed this revision:

| Suite | Result |
|---|---|
| `test/adi-know-03-activation.test.mjs` | 27 pass, 0 fail |
| `test/adi-know-03-exceptional-coverage.test.mjs` | 14 pass, 0 fail |
| `test/adi-lang01-language-authority.test.mjs` | 15 pass, 0 fail |
| `test/adi-lang01b-project-aware-selection.test.mjs` | 24 pass, 0 fail |
| `test/adi-lang01b-product-and-evidence-relevance.test.mjs` | 13 pass, 0 fail |
| `test/adi-lang01b-customer-brief-influence.test.mjs` | 8 pass, 0 fail |
| `test/adi-knowledge-writers.test.mjs` | 20 pass, 0 fail |
| `test/permanent-requirements-guard.test.mjs` | 11 pass, 0 fail |
| `test/report08e-equalisation-allowance.test.mjs` | 6 pass, 0 fail |

Four suites cannot execute in this environment because `vitest` is not installed
(`natural-writing-standard`, `proposal-writer-prompt-version`,
`design-intent-writing-contract`, `proposal-writer-12-acceptance`). They are unverified,
not passed, and are unaffected by this revision: no writer prompt, validator or version
stamp changed.

The production build is produced by the platform on save; nothing in this revision
touches the bundle.

**Checkpoint.** Parent commit `4adefede0` (implementation). This completion record adds:

- `test/adi-know-03-activation.test.mjs` — the activation and reconciliation suite.
- `docs/ADI_LANGUAGE.md` — §12A commercial emphasis, lessons 031 to 035, measured
  contribution, version history.
- `docs/ADI_KNOWLEDGE.md` — §12A activation status, the six activated records, the
  inactive reconciliation, writer integration.
- `docs/SOUND_PROOF_PERMANENT_REQUIREMENTS.md` — §15 requirements and enforcement rows.
- `README.md` — the three editorial authorities and the suites that protect them.
- `docs/ADI_KNOW_03_COMPLETION.md` — this record.

The restorable state is therefore `4adefede0` plus these six files. Authority version
`adi-language-2026-12-21.10`; executable catalogue fifty-five; approved lessons
thirty-five.

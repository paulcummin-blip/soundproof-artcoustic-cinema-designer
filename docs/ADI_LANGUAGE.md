# ADI Language

**Sound Proof's permanent shared editorial authority for intelligent customer-facing text.**

ADI-LANG-01. Authority version `adi-language-2026-12-23.13`.

Revision 13 (REPORT-10) adds one permanent principle to both documents: recorded installer
direction leads where relevant, a product's suitability may be explained from verified
facts, and a person's reason, wish or agreement needs a record.

ADI-LANGUAGE-01B makes the conditional guidance project-aware: it now responds to
the verified characteristics of the cinema being written about, not only to the
document type and the section names. See §12.

ADI-KNOW-03 completes the activation: the reviewed Education Library principles are
executable knowledge, and the two documents now lead with different commercial
subjects for the same cinema while sharing one deterministic interpretation of it.
See §12 and §12A. No engineering evidence, claim eligibility, fingerprint or stored
narrative is affected.

---

## 1. What ADI Language is, and what it is not

ADI Language governs **how** Sound Proof communicates an observation. It does not
decide what is true, and it does not decide what is worth saying.

| Authority | Responsibility | Where it lives |
|---|---|---|
| **ADI Engineering Evidence** | What is true about the design, its products and its performance. | Frozen evidence pack, published engineering authority, RP22 grading and presentation rules. |
| **ADI Commercial Intelligence** | Which eligible observations are interesting and worth communicating about this cinema. | REPORT-07D.3 eligibility (`adiPillarCommentary.js`), PROPOSAL-05 strength selection and narrative priority. |
| **ADI Language** | Vocabulary, tone, personality, phrasing and editorial judgement. | `base44/shared/adiLanguage/` and this document. |

ADI Language can never widen what may be claimed. Where a language rule and an
evidence rule disagree, the evidence rule wins, always.

### The three areas of knowledge it holds

1. **How we write.** Natural British English, the specialist cinema voice,
   commercial confidence, the IOTM.uk influence, vocabulary and phrasing.
2. **How we think about cinema.** Films, soundtracks, dialogue, atmosphere,
   immersion, the three pillars, the score, bass, picture scale and the pleasure of
   watching a film properly.
3. **How we sell an Artcoustic cinema.** Why a particular product, quantity,
   position or design decision is commercially interesting, and what the customer
   gains from it.

---

## 2. Source files

| File | Holds |
|---|---|
| `base44/shared/adiLanguage/adiLanguageIdentity.js` | The editorial identity, the example rule and the authority version. |
| `base44/shared/adiLanguage/adiLanguageSubjects.js` | The sixteen editorial subjects and their consolidated principles. |
| `base44/shared/adiLanguage/adiLanguageLessons.js` | The editorial lesson catalogue, with status and revision. |
| `base44/shared/adiLanguage/selectAdiLanguageGuidance.js` | Deterministic, budgeted, project-aware selection for one writing task. |
| `base44/shared/adiLanguage/projectRelevance.js` | The compact, allow-listed relevance summary: what this cinema actually is. |
| `base44/shared/adiLanguage/index.js` | The public surface. |
| `test/adi-lang01-language-authority.test.mjs` | Regression protection for the catalogue and the writers. |
| `test/adi-lang01b-project-aware-selection.test.mjs` | Regression protection for project-aware selection. |
| `test/adi-lang01b-customer-brief-influence.test.mjs` | Proves a recorded customer priority changes the guidance. |
| `test/adi-lang01b-product-and-evidence-relevance.test.mjs` | Proves product and published-evidence relevance, and its limits. |
| `test/fixtures/adiSelectionFixtures.mjs`, `test/fixtures/adiRelevanceFixtures.mjs` | Disposable cinemas used by those suites. Never production templates. |

### Existing authorities ADI Language consolidates rather than replaces

| Authority | Relationship |
|---|---|
| `docs/adi/PROPOSAL_EDITORIAL_PRINCIPLES.md` (PROPOSAL-05) | The foundation. Its governing principles are unchanged and remain the proposal's authority. |
| `writerNaturalWritingStandard.js` | Voice, sentence craft, repetition and the deterministic readings are unchanged. |
| `soundProofWritingAuthority.js` | The thinking guide, the sales authority and the client benefit standard are unchanged. |
| `reportCommercialWritingAuthority.js` (REPORT-07D.2) | Still governs the report opening's commercial purpose. |
| `adiPillarCommentary.js` (REPORT-07D.3) | Still decides which commercial observation is eligible. Untouched. |
| `designIntentBrief.js` | Still states the Design Intent's own content brief and word limit. |
| `noAiCommentaryAuthority.js` | The permanent no-commentary rule. ADI Language restates it as a lesson, never replaces it. |
| `docs/SOUND_PROOF_PERMANENT_REQUIREMENTS.md` §13, §14 | The register entries that record this authority. |

ADI Language adds editorial judgement. It removes no rule and weakens none.

---

## 3. The editorial identity

Held in `adiLanguageIdentity.js` and sent with every writing request.

ADI writes with the knowledge and confidence of an experienced British specialist
cinema designer who understands films, film sound, Artcoustic loudspeakers, the
engineering behind them and the practicalities of designing a room that works.

The reader should feel that someone has taken the trouble to understand this room,
this customer and how they want to enjoy their cinema. That every recommendation
has a purpose. That the equipment was chosen for a reason. That the investment buys
something they can picture.

The voice is natural British English, confident without superlatives, warm without
sentimentality, with genuine enthusiasm for watching films that is earned by the
design rather than asserted.

It is never generic AI prose, artificial excitement, poetic marketing, high street
advertising, a software report, an equipment list, a performance audit, or
sentimentality about family evenings.

**The acceptance test.** The customer should finish reading looking forward to
watching their first film in this cinema.

---

## 4. The sixteen editorial subjects

`always` marks the subjects every writing task receives. `owns` marks the section a
subject is the primary editorial guidance for, which is how the three pillars are
guaranteed to reach a proposal that writes them.

| # | Subject | Always | Owns |
|---|---|---|---|
| 01 | Our voice and personality | yes | — |
| 02 | Understanding the customer | — | — |
| 03 | The cinema experience | — | — |
| 04 | Commercial confidence and selling the design | — | — |
| 05 | Translating engineering into customer benefits | yes | — |
| 06 | Spatial Resolution | — | `spatial_resolution` |
| 07 | Dynamic Range | — | `dynamic_range` |
| 08 | Timbre Matching | — | `timbre_matching` |
| 09 | Dialogue and the front soundstage | — | — |
| 10 | Bass and low-frequency performance | — | `dynamic_range` |
| 11 | Picture scale and cinematic immersion | — | — |
| 12 | Artcoustic product knowledge and selection | — | — |
| 13 | Design, aesthetics and architectural integration | — | — |
| 14 | Natural phrasing and language to avoid | yes | — |
| 15 | Preferred and rejected editorial examples | documentation only | — |
| 16 | Document and section-specific application | yes | — |

Subject 15 is documentation only: the rule it states is delivered to every writer
by the example rule in the identity, so it is never selected into a prompt twice.

Each subject states editorial direction only. None of them carries a figure, a
product, a performance claim or an eligibility rule.

A subject may also name the verified project characteristics it is most useful for
(§12). That only moves it up or down the block: it never changes what the subject
says, and a subject is never withheld because a fact is unknown.

---

## 5. The lesson catalogue

Every lesson records a weaker passage, a preferred direction and **why the preferred
direction is better**. The reason is the part that matters. A lesson teaches
judgement and is never a sentence to reproduce.

### Statuses

| Status | Selectable | Meaning |
|---|---|---|
| `approved` | yes | An authorised lesson. |
| `illustrative` | yes | The preferred direction is a shape, not wording. |
| `proposed` | no | Recorded, not yet authorised. |
| `rejected` | no | Wording that must never be produced. Retained so the behaviour is recognised and tested. |
| `superseded` | no | Replaced by a later lesson. |

### Current catalogue

| ID | Subject | Title | Status |
|---|---|---|---|
| ADI-LANG-001 | 11 | Communicating picture scale | approved |
| ADI-LANG-002 | 10 | Selling multiple subwoofers | approved |
| ADI-LANG-003 | 07 | Communicating dynamic range | approved |
| ADI-LANG-004 | 09 | Explaining identical screen loudspeakers | approved |
| ADI-LANG-005 | 05 | Interpreting engineering achievements | approved |
| ADI-LANG-006 | 03 | Using film sound to explain a design | approved |
| ADI-LANG-007 | 04 | Commercial confidence without diminishing the design | approved |
| ADI-LANG-008 | 04 | Avoiding unnecessary negative comparisons | approved |
| ADI-LANG-009 | 12 | Justifying the investment in additional equipment | approved |
| ADI-LANG-010 | 03 | Cinema first | approved |
| ADI-LANG-011 | 02 | Individuality | approved |
| ADI-LANG-012 | 05 | Exceptional engineering results | approved |
| ADI-LANG-013 | 05 | Explain the decision, do not announce it | approved |
| ADI-LANG-014 | 14 | No future-proofing and no bare foundations | approved |
| ADI-LANG-015 | 06 | Movement needs a mechanism | approved |
| ADI-LANG-016 | 02 | Personalisation stays proportionate | approved |
| ADI-LANG-017 | 14 | Cinema terminology | approved |
| ADI-LANG-018 | 03 | One shared experience, not a row comparison | approved |
| ADI-LANG-019 | 14 | Never expose the work | approved |
| ADI-LANG-020 | 14 | Punctuation and connectives | approved |
| ADI-LANG-021 | 04 | Sell the cinema, then show why it is true | approved |
| ADI-LANG-022 | 14 | Measured vocabulary, not superlatives | approved |
| ADI-LANG-023 | 05 | A principle is not a promise | approved |
| ADI-LANG-024 | 09 | Dialogue comes from the picture | approved |
| ADI-LANG-025 | 12 | **Rejected:** every channel as a dedicated claim | rejected |
| ADI-LANG-026 | 05 | **Rejected:** a parameter table as a strength | rejected |
| ADI-LANG-027 | 12 | The scalability of the Artcoustic range | approved |
| ADI-LANG-028 | 12 | Artcoustic sensitivity and efficiency | approved |
| ADI-LANG-029 | 12 | Celebrate the specified product on its own merits | approved, **permanent** |
| ADI-LANG-030 | 05 | Reserve already spent is not spare output | approved |
| ADI-LANG-031 | 06 | How loud is not how deep | approved |
| ADI-LANG-032 | 13 | The decisions before the expenditure | approved |
| ADI-LANG-033 | 06 | One bounded analogy, and no more | approved |
| ADI-LANG-034 | 13 | One decision protecting another | approved |
| ADI-LANG-035 | 14 | Know when the detail adds nothing | approved |

ADI-LANG-029 is the first lesson delivered through the permanent principles block.
It holds its stable id, its subject and its history, and the selector never returns
it as a conditional lesson, so it can never occupy one of the three specialist
positions.

The full text of every lesson, with its conditions and revision, is in
`adiLanguageLessons.js`. The first eight were supplied directly in the REPORT-07E
review. ADI-LANG-013 to ADI-LANG-023 are consolidated from principles already
stated in `soundProofWritingAuthority.js`, PROPOSAL-05 and the natural writing
standard. ADI-LANG-024 was supplied in the same review. ADI-LANG-027 and
ADI-LANG-028 were supplied in the Section 1C review of Artcoustic product
knowledge and commercial understanding.

> **Numbering note.** Section 1C asked for these two lessons as `ADI-LANG-013` and
> `ADI-LANG-014`. Those ids were already assigned, and a stable id is never
> renumbered, so both were recorded under the next free ids with the requested
> titles unchanged. Their subject and their editorial meaning are exactly as
> supplied.

### Section 1C: how we sell an Artcoustic cinema

Two lessons hold permanent, conditional Artcoustic product knowledge: the
understanding ADI should have and draw on where it is relevant. Neither is a
compulsory selling point, and neither is a paragraph that appears in every
proposal.

**ADI-LANG-027, the scalability of the Artcoustic range.** Artcoustic offers a
scalable range, which allows the designer to select an appropriate model for the
individual cinema, taking account of the screen size and available installation
space, the listening distance, the room dimensions, the required SPL capability,
the selected RP22 performance objectives, the brief and budget, the architectural
and aesthetic requirements, and the available amplification. A customer may
require Level 2 SPL performance, and the appropriate model then depends on the
listening distance and the requirements of that particular project.

The commercial principle is intelligent specification: we select the appropriate
product from the range to achieve the intended result for the individual cinema. A
larger or more expensive loudspeaker is not automatically the better
recommendation, and a smaller model that comfortably fulfils the design brief is
an equally valid and positive design decision. Where appropriate, the copy
communicates the confidence that comes from selecting equipment specifically for
the room and the customer's requirements.

Illustrative editorial direction, recorded as the shape of the intended commercial
understanding and never as fixed production sentences:

> The Artcoustic range allows us to tailor the loudspeaker specification to the
> size of the screen, the listening distance and the performance required in each
> individual cinema.

> The models specified here have been selected to provide the output required at
> the listening position, while making efficient use of the space available behind
> the screen.

The supplied example named a product family. A lesson never carries a product, so
the recorded preferred direction keeps the shape of the sentence and leaves the
model to the evidence of the project being written.

**ADI-LANG-028, Artcoustic sensitivity and efficiency.** ADI understands the
importance of Artcoustic's high-sensitivity loudspeaker designs and their ability
to achieve substantial sound pressure levels with relatively modest amplifier
power requirements. It understands the relationship between loudspeaker
sensitivity, available amplifier power, listening distance, the required sound
pressure level, loudspeaker output capability and the dynamic demands of film
soundtracks. This is an important part of the rationale behind an Artcoustic
loudspeaker selection.

Where it is commercially relevant and supported by the actual product
specification, the copy may explain that high sensitivity allows impressive cinema
sound levels to be achieved without unnecessarily demanding amplification
requirements.

> One of the advantages of Artcoustic's high-sensitivity loudspeaker designs is
> their ability to deliver substantial cinema sound levels with relatively modest
> amplifier power requirements.

> The efficiency of the selected loudspeakers is particularly valuable in a cinema
> of this size, allowing us to achieve the required sound levels with a practical
> amplification solution.

Neither lesson permits a claim of additional dynamic headroom, lower distortion,
reduced compression, lower electricity consumption or superior sound quality from
sensitivity alone, and neither permits an invented sensitivity figure, amplifier
rating or performance comparison. Any statement that a specific model achieves a
particular performance target rests on the existing authoritative product
assessment and the published engineering evidence. Unlimited listening distance,
universal suitability and guaranteed achievement of a target are never claimed
where the engineering does not support them.

**Where both lessons may be used.** They are available to all relevant commercial
writing: Why This Specification, product selection explanations, Design Overview,
Design Intent, Dynamic Range, System and Products, and relevant system comparisons
and upgrade explanations. They are used selectively and naturally, where they add
meaningful value to the customer's understanding. High sensitivity, scalability,
amplification and SPL targets are not repeated across sections when another design
benefit would be more interesting to the customer.

Both lessons are in the ordinary selection framework. They carry subject 12,
Artcoustic product knowledge and selection, and the writer sections listed above,
so they are offered where that guidance is offered and are subject to the same
budget as every other lesson. Neither adds an engineering calculation, changes
product selection logic, or widens what may be claimed. Subject 12 carries the same
understanding as standing guidance, so the knowledge is present even when neither
lesson is selected.

**ADI-LANG-030, reserve already spent is not spare output.** REPORT-08E. A
published output capability is assessed after the positive equalisation demand and
the applicable safety margin have already been deducted. The difference between
that capability and the selected target is therefore not spare playback headroom,
spare capacity or a reserve the customer still holds, and describing it as one
counts the same allowance twice. The copy states that the selected target is met
and lets the published capability stand on its own where the technical page states
it. No figure is attached to the gap, no output claim is derived from it, and the
output capability is never presented as available at the extension frequency.

The lesson carries subject 05, translating engineering into customer benefits, and
the Dynamic Range, Timbre Matching, Design Overview and Design Summary sections. A
design with subwoofers and published bass output reaches it more often; it gates
nothing, so a modest result still receives it. It is conditional, in the ordinary
selection framework, and it changes wording only: the level, the target, the
capability and the conditions of assessment are stated exactly as published.

The factual half of the same principle is recorded as ADI Knowledge K-A07-02, so
the evidence relationship is available to the writer even when this lesson is not
selected.

### Rejected material

ADI-LANG-025 records a deterministic paragraph that was published and then
rejected: a role count in the product schedule does not establish that every
channel is independently served. It is kept so the behaviour is recognised and so
the regression suite can prove it is never selectable.

The deterministic Technical Report paragraph library has **not** been promoted to
approved lessons. Several of its paragraphs were explicitly rejected. The
eligibility work that library established (REPORT-07D.3) remains valuable and is
preserved independently of the quality of any paragraph.

---

## 6. How the guidance reaches a writer

Both existing generated writing paths are connected, and neither is otherwise
changed:

- the Client Proposal narrative (`buildWriterPrompt`, proposal path);
- the Technical Report Design Intent (`buildWriterPrompt`, Design Intent path).

Selection is deterministic, bounded and cheap:

1. The identity and the example rule are always sent, in full.
2. The subjects that apply to this document and to the sections the writer was
   actually given are sent in priority order until a character budget is reached.
3. The approved lessons matching those sections, and the verified characteristics of
   this cinema, are sent best match first, until their own budget is reached.
4. Every lesson is teaching material. The example rule sent with it states that the
   weaker passage, the preferred direction, the reason and the principle are read for
   the judgement they demonstrate and are never copy: a principle is a thing to look
   for, not a sentence to place in the document.

**The budget is the ceiling, not the catalogue.** A lesson or subject that does not
fit is simply not sent; it stays available to a task it does fit. That is what lets
the library grow substantially without the prompt growing with it.

| Document | Subject budget | Lesson budget | Max subjects | Max lessons |
|---|---|---|---|---|
| Client Proposal | 9,000 chars | 3,600 chars | 10 | 3 |
| Report Design Intent | 5,200 chars | 3,400 chars | 6 | 3 |

The lesson ceiling is sized so that all three specialist positions can be filled by
real lessons. The longest approved lesson is roughly 1,500 characters, so a smaller
ceiling would quietly reduce every task to two lessons and leave the third position
decorative.

### Guidance gated on evidence strength

ADI-KNOW-03, ADI-LANG-012. Two characteristics describe how good this cinema's own
published results are, rather than what the design is made of or what the customer
asked for: a notable strength, and a modest reading. A lesson whose eligibility is one of them is
guidance about interpreting the strength of the evidence, and it is narrow by
construction: it lists few sections, and only the designs that genuinely qualify meet
its condition. Scoring breadth and incidence alone penalised it twice, so an eligible
lesson could rank fourth of twenty-three against a ceiling of three and stay silent.

Meeting that classification now counts as one verified characteristic, worth exactly
what one characteristic was already worth. Three limits keep it honest:

- **It is a score, never a guarantee.** The lesson still earns its place against the
  rest of the catalogue. Nothing is reserved for it.
- **Only a stated classification counts.** A design that states neither receives
  nothing, and an absent fact still excludes nothing.
- **The position is paid for by redundancy.** Where that lesson and a broader lesson
  on the same subject would both be sent, the broader one steps back and remains
  available as a substitute if the reserved lesson cannot be sent. The position was
  already being spent on that subject; it is not taken from a different question.

No ceiling, character budget, declared weight, relevance signal, eligibility rule or
writer input changed. The selection reports `coverage_lesson_id` when the reserved
lesson actually fitted the ceiling, so the outcome is read from the selection
metadata rather than inferred.

### Measured contribution

Measured across the eight disposable cinemas of the ADI-LANGUAGE-01B fixtures, in
both documents, against the same prompts built without project-aware selection:

| Document | ADI Language block | Total prompt | Change in total prompt | Subjects sent | Lessons sent |
|---|---|---|---|---|---|
| Client Proposal | 14,813 to 15,695 chars | 296,236 to 298,638 chars | −0.18 % to +0.26 % | 10 | 2 to 3 |
| Report Design Intent | 10,792 to 11,682 chars | 234,447 to 235,433 chars | +0.18 % to +0.56 % | 5 to 6 | 2 to 3 |

The Design Intent ceiling of 3,400 characters is what allows a third specialist
lesson to fit where the evidence supports three. That is the whole of the measured
growth: about 1,300 characters on a 234,000-character prompt.

Project-aware selection is therefore free in prompt size: it changes WHICH guidance
is sent far more than how much. No provider call, generation stage, output section
or storage schema is added. The block is composed into the prompt and nowhere else.

### Why the writer input is untouched

ADI Language is composed at the **prompt** level, never into the writer input
object. The writer input carries the evidence fingerprint that decides whether a
stored narrative may still be displayed. Keeping the editorial identity out of it
means:

- an editorial revision never makes a stored narrative look stale;
- no issued document is invalidated;
- no dealer-approved copy is replaced automatically;
- a deliberate regeneration still uses the latest approved editorial revision.

---

## 7. Universal lessons, project context and dealer edits

These are deliberately separate, and only one of them becomes ADI Language.

| Kind | Treatment |
|---|---|
| Permanent editorial identity | ADI Language. Always sent. |
| Universal writing principle | ADI Language subject. |
| Conditional cinema or product knowledge | ADI Language subject or lesson, with its conditions stated. |
| Approved editorial example | ADI Language lesson, marked illustrative. |
| Permanent factual rule | Its own factual authority. Never moved into ADI Language. |
| Individual customer requirement | The project's own brief and design context. Never global. |
| Dealer-specific preference | The dealer's own account settings. Never global. |
| One-off edit to one proposal | That proposal's edit layer only. Never global. |

A dealer editing a customer's proposal never changes the global writing style. A
customer's requirements never leak into another customer's narrative. Lessons are
anonymised and generalised before they enter the catalogue.

---

## 8. "Add this to ADI Language"

This is a permanent development instruction, in the same class as adding a
requirement to the Standing Requirements Register.

It means:

1. **Capture** the original observation and the passage that prompted it.
2. **Identify** the preferred direction.
3. **Extract** the transferable editorial principle, not the sentence.
4. **Establish scope**: which documents, which sections, and what evidence or
   configuration conditions it depends on.
5. **Check** it against the existing subjects and lessons, and against the factual
   authorities it must not contradict. Resolve a conflict rather than holding two
   contradictory lessons.
6. **Approve** it: decide the status honestly. `proposed` and `rejected` are real
   states, not failures.
7. **Add** it to `adiLanguageLessons.js` with the next free id and a revision entry.
8. **Protect** it with a regression assertion where the behaviour is testable.
9. **Make it available** to every relevant writer. Adding it centrally is enough:
   no document prompt is edited separately.

A new lesson is maintainable in one file. No administration interface exists at this
stage, and none is needed for the catalogue to grow.

Source-based changes are available in the environment they are deployed to. A change
in source is not available in Production until the app is published.

---

## 9. Revision history

| Version | Date | Change |
|---|---|---|
| `adi-language-2026-12-21` | 2026-12-21 | ADI-LANG-01. The authority is established: identity, sixteen subjects, twenty-six lessons, deterministic budgeted selection, and connection to both existing writers. |
| `adi-language-2026-12-21.2` | 2026-12-21 | Section 1C. Two conditional Artcoustic product knowledge lessons added: ADI-LANG-027, the scalability of the range, and ADI-LANG-028, sensitivity and efficiency. Subject 12 gains the same understanding as standing guidance and is extended to the Design Intent and Dynamic Range sections. No engineering calculation, product selection rule or evidence rule changed. |
| `adi-language-2026-12-21.5` | 2026-12-21 | Selected specialist context for both writers within the subject budget. Condensed subjects 01 and 16. |
| `adi-language-2026-12-21.4` | 2026-12-21 | Know the engineering. Sell the experience. Lead with what the client will hear, see or gain in this room. Use technical terms only when they clarify a decision or answer an interest expressed in the brief. Explain them plainly. Every benefit needs support from the supplied evidence. |
| `adi-language-2026-12-21.3` | 2026-12-21 | ADI-LANGUAGE-01B. Selection becomes project-aware: it reads a compact allow-listed summary of the verified facts the writer already holds. Universal principles move into a permanent block that never competes for a specialist position. ADI-LANG-029 records the permanent principle that the specified product is celebrated on its own merits. Declared editorial weights and a stable id tie-break replace catalogue order. No engineering calculation, product selection rule, evidence rule, fingerprint or stored narrative is touched. |
| `adi-language-2026-12-21.7` | 2026-12-21 | ADI-KNOW-03. Two conditional lessons read from the Education Library: ADI-LANG-031 separates how loud the bass is from how deep it reaches, and ADI-LANG-032 puts the design decisions before the expenditure. No engineering calculation, product selection rule or evidence rule changed. |
| `adi-language-2026-12-21.8` | 2026-12-21 | REPORT-08E refinement. The permanent principles block gains one universal factual protection: the difference between a published output target and the predicted post-equalisation capability is never described as unused playback headroom, spare capacity or a numerical equalisation allowance. It forbids one reading of a published pair of figures and never asks a writer to discuss subwoofers or equalisation. The positive explanation stays conditional in ADI-LANG-030, whose relevance is now the narrow published output assessment (P14 target and post-eq capability both stated) rather than subwoofer count or a strong bass grade. No lesson or prompt budget increased. |
| `adi-language-2026-12-21.9` | 2026-12-21 | ADI-LANG-012 exceptional engineering result selection correction. Meeting the evidence classification of the project's own published results counts as one verified characteristic, so guidance gated on the strength of that evidence is no longer ranked as though its gate did not exist; where it and broader guidance on the same subject would both be sent, the broader one steps back and remains available as a substitute. ADI-LANG-012 now reaches both writers on an exceptional design and stays absent from a modest or merely notable one. No ceiling, character budget, declared weight, relevance signal, eligibility rule, engineering calculation, fingerprint or stored narrative changed. Preparatory to the wider ADI-KNOW-03 workstream, which remains open. |
| `adi-language-2026-12-21.6` | 2026-12-21 | REPORT-08E. ADI-LANG-030 records that an equalisation allowance and safety margin already deducted from a published output capability is never described as spare headroom, spare capacity or a reserve still in hand, and that output capability is never presented as available at the extension frequency. Conditional, weight 2, subject 05. The factual half is ADI Knowledge K-A07-02. No engineering calculation, product selection rule, evidence rule, fingerprint or stored narrative is touched. |
| `adi-language-2026-12-21.10` | 2026-12-21 | ADI-KNOW-03 completed. Six reviewed records activated (K-A02-02, K-A02-03, K-A04-04, K-A06-02, K-A08-04, K-B09-01), taking the executable catalogue from forty-nine to fifty-five, with a per-section breadth cap so the specialist understanding is spread across a document instead of spent on one section. Three Education Library lessons approved (ADI-LANG-033, 034, 035) and the coordinated commercial emphasis added: sixteen subjects classified report-led, proposal-led or shared, applied as a ranking bonus inside the existing budgets. The Technical Report and the Client Proposal now lead with different subjects for the same cinema, a change of customer brief changes the emphasis, and neither document depends on the other. Measured growth across eight cinemas and both documents is 0.15 % to 0.42 % of the assembled prompt. No engineering calculation, claim eligibility rule, ceiling, provider call, generation stage, fingerprint or stored narrative changed. |

A revision bumps `ADI_LANGUAGE_VERSION` and adds a row here. The version is recorded
in the generation's own audit metadata and is never part of an evidence fingerprint.

---

## 10. Historical material that could not be verified

Recorded honestly rather than reconstructed:

- **The earlier conversations are not available.** The editorial direction supplied
  during months of proposal development exists in this project only where it was
  already written into a prompt, a standard, a test or a checkpoint document. Where
  it was not, it is not represented here.
- **IOTM.uk source material.** The influence is recorded in PROPOSAL-05 and carried
  into the identity, but the original IOTM.uk passages and any permission to reuse
  them are not in the project.
- **Rejected wording from earlier reviews.** Only rejections that were recorded in a
  source file are represented (ADI-LANG-025, ADI-LANG-026). Others are known to have
  occurred and their exact wording is not available.
- **Dealer reviews and genuine proposal edits.** The edit layer exists in the data,
  but no curated, permission-cleared set of before-and-after passages has been
  supplied to the project.

Material to supply separately, when convenient: approved IOTM.uk passages or links
with permission to use them as internal references; curated before-and-after
passages from genuine reviews with the reason for each change; and any product
explanation whose benefit is known to be supported by the manufacturer's own
evidence.

---

## 11. Regression protection

`test/adi-lang01-language-authority.test.mjs` proves:

- one catalogue, sixteen subjects, stable lesson ids and a status for every lesson;
- only approved and illustrative lessons can reach a writer, and the rejected and
  proposed ones never can;
- selection is deterministic, document-scoped and bounded by its budget;
- the proposal receives all three pillar subjects when it writes the pillars;
- the proposal and the Design Intent receive different guidance from one authority;
- no em dash reaches a prompt;
- the block is composed into both writers' prompts, and the writer input is not
  mutated, so no fingerprint, stored narrative or issued document can be affected.

`test/adi-lang01b-project-aware-selection.test.mjs` proves:

- the permanent principles reach both writers for every fixture, and a permanent
  lesson never appears as a conditional selection;
- designs requesting identical sections receive different guidance;
- a stated fact excludes a lesson and an absent fact never does;
- selection is deterministic, bounded, independent of section order and of
  catalogue position, and a candidate that does not fit is skipped rather than
  fatal;
- the rejected lessons stay unselectable, the report-only lesson stays report-only,
  and every stable id survives;
- no claim, figure or other project's product reaches a prompt, and no provider
  call, generation stage or request field is added.

`test/adi-lang01b-customer-brief-influence.test.mjs` proves that one cinema with one
different recorded priority receives different guidance, in both documents, without
any customer sentence, product, figure or level entering the prompt.

`test/adi-lang01b-product-and-evidence-relevance.test.mjs` proves that array
classification comes only from the owner-supplied list, that no lesson can require
an array, that an array and a non-array specification receive identical lessons and
identical permanent principles, and that each published strength changes the
specialist guidance while modest evidence attracts no exceptional lesson.

---

## 12. Project-aware selection (ADI-LANGUAGE-01B)

### Why it was needed

ADI-LANGUAGE-01A selected from the document type and the requested section names.
Measured across the eight disposable cinemas of the regression fixtures, that meant
every cinema received the same guidance: the same two proposal lessons
(ADI-LANG-027, ADI-LANG-028) and the same three Design Intent lessons
(ADI-LANG-001, ADI-LANG-003, ADI-LANG-002), whatever the room, the products, the
customer's priorities or the published results.

01B adds one input: a compact, allow-listed summary of the verified facts the
writer was already given.

### The relevance summary

`projectRelevance.js` reads the writer input and states it as booleans. It
calculates nothing, grades nothing, rounds nothing, and mints no claim. It never
mutates the input, the evidence pack or any stored project.

Every signal is **tri-state**: true, false, or absent.

- **true** can promote guidance;
- **false** can exclude guidance that requires the fact;
- **absent** excludes nothing.

An unknown project therefore receives the full eligible set, exactly as it did
before this change. Only a stated fact can remove a lesson.

| Group | Signals |
|---|---|
| Seating | `single_seating_row`, `multiple_seating_rows` |
| Subwoofers | `single_subwoofer`, `multiple_subwoofers`, `multiple_bass_sources`, `front_rear_subwoofers` |
| Channels and products | `identical_screen_speakers`, `mixed_screen_models`, `different_sizes_across_roles`, `array_model_specified`, `additional_equipment` |
| Screen and room | `front_projection_screen`, `acoustically_transparent_screen`, `front_stage_behind_screen`, `large_screen`, `long_listening_distance`, `compact_room` |
| Published results | `strong_dynamic_range`, `strong_bass_output`, `strong_spatial_resolution`, `exceptional_bass_consistency`, `notable_strength`, `modest_evidence` |
| Recorded intent | `dialogue_priority`, `family_shared_use`, `architectural_priority`, `bass_priority`, `recorded_customer_priority` |
| Derived | `output_demand`, `specification_scalability` |

The two derived signals combine facts that are already stated. They never introduce
one: `output_demand` is true only for a stated long listening distance, a stated
strong published dynamic result, or three or more bass sources. A room merely having
four overhead loudspeakers is not an output demand.

The customer's own words are read for keyword presence and never leave the module.
Only booleans travel onward, so no customer wording can become an instruction to a
selection rule.

### How a candidate is ranked

1. **Section match**: a subject that owns a section the writer was given scores 10,
   plus 1 for each further section it lists.
2. **Project relevance**: 1 for each matched signal, 3 for each matched *priority*
   signal. The priority signals are `dialogue_priority`, `family_shared_use`,
   `architectural_priority`, `bass_priority`, `recorded_customer_priority`,
   `exceptional_bass_consistency` and `modest_evidence`.
3. **Declared editorial weight**: 0 to 3, stated once per lesson in
   `ADI_LANGUAGE_LESSON_WEIGHTS`. This is an editorial property, never catalogue
   chronology.
4. **Stable id tie-break**: a hash of the lesson's own id, so reordering the
   catalogue changes nothing and no lesson is advantaged by when it was written.

A candidate that does not fit the remaining budget is skipped, and a later candidate
that does fit is still considered, so one long lesson cannot deny the writer every
remaining relevant one.

### Permanent versus conditional

| Kind | Where it lives | Competes for a specialist position |
|---|---|---|
| Editorial identity | The identity block, always sent | No |
| Example rule | The template rule, always sent | No |
| Permanent editorial principles | The permanent block, always sent | No |
| Permanent lesson (ADI-LANG-029) | The permanent block | **No** |
| Conditional specialist lesson | The three conditional positions | Yes |
| Subject guidance | The subject block, within its budget | No |

The permanent block carries the universal commercial principles in concise form:
celebrate the specified product on its own merits, never present it as an entry
point or a compromise, never turn another product's lack of a capability into a
criticism, state a genuine material shortfall once and plainly, and never invent a
characteristic, a figure or a comparison. It is deliberately short, carries no
example and no product, and is not a template.

Universal principles therefore reach every task without ever consuming one of the
three specialist positions, and the illustrative lessons stay conditional, so the
prompt does not grow with the catalogue.

### Array classification authority

Exactly seven current Artcoustic models are arrays, confirmed by the manufacturer and
the product owner:

| Manufacturer-confirmed array product | Catalogue key |
|---|---|
| `EVOLVE 4-2` | `evolve-4-2` |
| `EVOLVE 6-3` | `evolve-6-3` |
| `EVOLVE 8-4` | `evolve-8-4` |
| `Spitfire Q 4-3` | `q4-3` |
| `Spitfire Q 6-3` | `q6-3` |
| `Spitfire Q 4-5` | `q4-5` |
| `Spitfire Q 8-5` | `q8-5` |

Every other current model is non-array. The fact is recorded once, in the shared
product catalogue (`base44/shared/proposalProductCatalogue.js`), as the `array` flag
on those seven products. ADI Language does not hold a second copy: `ADI_ARRAY_MODEL_KEYS`
and `ADI_ARRAY_MODELS` are read from that catalogue, so a further editorial consumer
cannot drift from it.

A model recorded in the frozen schedule is resolved to a catalogue product through the
catalogue's own matcher, which accepts the catalogue spelling, case and spacing
variants, so `Spitfire Q 4-3`, `Spitfire Q4-3` and `Spitfire Q 6-3` all resolve. A name
the catalogue cannot resolve is non-array, including a bare family shorthand such as
`Spitfire Q6`. Nothing is inferred from a family, a naming pattern, a driver count, a
cabinet size, a price or an appearance, and a product added later is non-array until
the manufacturer confirms it.

In a mixed system only the confirmed array models are recorded as arrays. ADI may
celebrate the array technology of those loudspeakers while explaining the suitability
of the others positively, and never implies that every loudspeaker in the system is an
array. The classification is a commercial product fact only: it changes no acoustic
propagation, directivity, SPL, coverage assessment, recommendation, RP22 grade, ASDR
result, fingerprint or published evidence.

Array classification can only ever promote subject 12, Artcoustic product knowledge
and selection. **No lesson requires an array**, so no array technology claim can be
manufactured for a model that is not on the list, and an array and a non-array
specification receive identical lessons and identical permanent principles. Other
loudspeakers are described on their own characteristics.

### What project-aware selection may never do

- It may not calculate, grade, re-grade or round a result. Published levels are read
  as published.
- It may not authorise a claim. Every eligibility, scope, product, privacy and
  validation rule stays where it was; the lessons shape how an eligible observation
  is expressed.
- It may not require that a subject or lesson appears in the finished narrative.
- It may not carry one project's facts into another project's prompt.
- It may not add a provider call, a generation stage or a writer input field.

### Measured evidence

One cinema, one different recorded customer priority at a time. Same room, same
products, same published results, same requested sections.

| Priority | Selected subject ids (proposal) | Selected lessons (proposal) | Selected lessons (Design Intent) |
|---|---|---|---|
| Dialogue clarity | 14, 16, 05, 01, **09**, 10, 08, 07, 06, 12 | **024**, 027, 009 | **024**, 027, 001 |
| Discreet integration | 14, 16, 05, 01, **13**, 10, 08, 07, 06, 12 | 027, 009, 013 | 027, 009, 008 |
| Impact and dynamic performance | 14, 16, 05, 01, 10, 08, 07, 06, 12, 09 | **002**, 027, 013 | **002**, 027 |
| No recorded priority | 14, 16, 05, 01, 10, 08, 07, 06, 12, 09 | 027, 009, 013 | 027, 009, 008 |

One cinema, one different screen loudspeaker identity at a time.

| Screen model | Array | Subject 12 position | Selected lessons (proposal) |
|---|---|---|---|
| `EVOLVE 1-1` | no | 9th | 027, 009, 013 |
| `EVOLVE 2-1` | no | 9th | 027, 009, 013 |
| `EVOLVE 3-1` | no | 9th | 027, 009, 013 |
| `Spitfire Q6` (bare shorthand) | no | 9th | 027, 009, 013 |
| `EVOLVE 4-2` | yes | 5th | 027, 009, 013 |
| `EVOLVE 6-3` | yes | 5th | 027, 009, 013 |
| `EVOLVE 8-4` | yes | 5th | 027, 009, 013 |
| `Spitfire Q 4-3` | yes | 5th | 027, 009, 013 |
| `Spitfire Q 6-3` | yes | 5th | 027, 009, 013 |
| `Spitfire Q 4-5` | yes | 5th | 027, 009, 013 |
| `Spitfire Q 8-5` | yes | 5th | 027, 009, 013 |

All seven array models and every non-array model receive the same three lessons: the
classification moves subject 12 earlier in the block and selects no lesson of its own.

One cinema, one different set of published results at a time.

| Published strength | Selected lessons (proposal) | Selected lessons (Design Intent) |
|---|---|---|
| Exceptional bass consistency (P20 L4) | **005**, **012**, 027 | **012**, 005, 027 |
| Strong dynamic range (P12, P13 L3) | 027, **028** | 027, **003**, 024 |
| Strong spatial performance (P5, P6, P9, P10 L3) | 027, 009, **015** | 027, 009, 008 |
| Modest performance (all L2) | 027, 009, 013 | 027, 009, 008 |

Every stated strength changes the specialist guidance. Modest evidence attracts no
exceptional-result lesson, and still receives guidance.

## 12A. Coordinated commercial emphasis (ADI-KNOW-03)

The two documents answer different questions about one cinema. The Technical Report
Design Intent explains the engineering to a professional reader. The Client Proposal
explains the experience and the investment to the customer. Both are built from the
same deterministic project interpretation, and neither depends on the other having
been generated, approved or kept.

Each of the sixteen subjects is classified as report-led, proposal-led, or shared, in
`ADI_SUBJECT_DOCUMENT_EMPHASIS`. The classification is a small ranking bonus inside
the existing subject budget (`ADI_SUBJECT_DOCUMENT_EMPHASIS_WEIGHT`). It reorders
subjects that the design already qualifies; it cannot qualify a subject on its own,
because a subject with no supporting fact is still excluded before ranking. The same
bonus applies to conditional lessons through their subject, so a lesson the document
leads with can come forward and one it does not lead with steps back. A displaced
lesson remains available as a substitute; nothing is deleted from the catalogue.

`buildCommercialPlan` returns the ranked subjects with the observation each one is
allowed to make. `commercialEmphasisLines` renders at most three of them as
`--- COMMERCIAL EMPHASIS ---` inside the existing block: one sentence naming the
subjects this document leads with, the statement each subject may make, and an
explicit instruction that the emphasis changes what is led with, never the evidence,
the claim eligibility or the figures. The plan states no number and no claim id.

Consequences that are permanent:

- The Technical Report and the Client Proposal sound like the same specialist while
  leading with different subjects for the same cinema.
- A change to the customer brief changes the emphasis, because the brief is read as a
  verified fact like any other. Changing the brief never changes the cinema.
- No provider request, generation stage, output section or stored field is added. The
  plan is composed inside the existing block and nowhere else.
- Neither document may suppress information because the other would cover it, and
  neither is regenerated or invalidated by the other.

### Measured contribution

Measured across the eight disposable cinemas of the ADI-LANGUAGE-01B fixtures, in both
documents, against the same prompts built from the previous authority:

| Document | ADI Language block | Whole prompt | Change in whole prompt |
|---|---|---|---|
| Client Proposal | 15,061 to 15,837 chars, now 15,686 to 16,264 | 296,589 to 298,704 chars, now 296,438 to 299,283 | −0.05 % to +0.25 % |
| Report Design Intent | 10,981 to 11,597 chars, now 11,971 to 12,259 | 233,268 to 234,670 chars, now 234,258 to 235,138 | +0.17 % to +0.42 % |

Seven of the sixteen selections changed content: six knowledge records were gained,
three lessons were gained and one was displaced by a lesson the document leads with.
The editorial block remains about 5.3 % of the assembled prompt. No provider call,
generation stage, output section or storage schema is added.

### ADI Knowledge (implemented through ADI-KNOW-03)

ADI-LANG-02 is now implemented in the writer extension (see the section at the end of
this document); ADI Knowledge is the knowledge authority beside it, not a second
writing standard. The Education Library principles themselves are executable
knowledge, ingested and activated through ADI-KNOW-03: fifty-five reviewed records,
offered only on the fact each one states, within the existing four-record and
per-section ceilings. The agreed constraints are recorded here so the work cannot
drift:

- ADI Knowledge uses Education Library principles for specialist understanding,
  design reasoning and commercial explanation, and never reproduces whole documents.
- Current approved engineering evidence, product specifications and calculation
  rules take precedence over any educational principle.
- An educational principle can never establish a project-specific performance claim.
- ADI Language remains the editorial authority; ADI Knowledge is a separate
  knowledge authority and does not become a second writing standard.

## The coordinated Technical Report narrative (ADI-LANG-02, implemented)

The Technical Report no longer asks for the Design Intent alone. It asks for the six
sections of one engineering document in a single request, in the order the report
reads them: Design Intent, Spatial Resolution, Dynamic Range, Timbre Matching, System
& Products and The Subwoofer System.

Why together rather than one at a time: the editorial failure this prevents is
repetition. Asked separately, each writer explains the design's strongest point,
because it is the strongest point of every section's subject. Asked together, the
writer decides once which section carries which story, and the coordination rule
states the consequence plainly — an achievement may be introduced in the Design
Intent and explained in its own section, and never explained twice.

- **One editorial identity, two documents.** The same voice, the same permanent
  principles and the same prohibitions reach the report writer as reach the proposal
  writer. What changes is the subject: the report explains the design that has been
  specified, and it never summarises the proposal, explains the assessment, the
  software or the writing process.
- **Omission is an editorial act, not a failure.** Five sections are optional. A
  design with nothing worth saying about a subject returns that section empty, and the
  document prints nothing for it. General praise is never substituted for an
  observation, and a section never announces that no strength was found.
- **The Design Intent keeps its own brief.** The report's accumulated protections —
  the banned opening, the banned filler, the three performance ideas, the
  predicted-capability rule, the per-seat honesty rule — are carried whole, with only
  the coordinated conciseness rule appended. The Client Proposal's decision-summary
  requirement is not appended to them: it is written for a proposal and would conflict
  with the report brief it would sit beside.
- **Budgets are page capacity.** A pillar's hard limit is the capacity of the lightest
  composition the highlights page ever prints, so writing more can never add a page to
  a short design. A heavier composition continues through the existing REPORT-05B
  authority, whole sections at a time. Targets are guidance and are never padded
  towards. See `docs/ADI_LANG_02_PAGE_CAPACITY.md`.

ADI Language remains the editorial authority for all six sections; ADI Knowledge
remains a separate knowledge authority; the engineering evidence remains the only
authority for any performance statement.

## ADI-INT-01 · British English originals

Revision adi-language-2026-12-23.12 keeps the original in British English for both writers, including a brief written in another language. Preferences are separate from the writing request. Only accepted English revisions can seed a translation draft. Language availability in preferences does not indicate editorial approval, PDF font support or localised interface coverage.

ADI-INT-01.1 separates how the master language is described from what it is. On screen the master language is simply **English**; in the record it remains British English written under the canonical `en-GB` locale, and this editorial authority is unaffected. Internal locale codes are not shown beside ordinary language selections. See `docs/ADI_INT_01_INTERNATIONAL.md`.

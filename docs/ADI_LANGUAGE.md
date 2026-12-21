# ADI Language

**Sound Proof's permanent shared editorial authority for intelligent customer-facing text.**

ADI-LANG-01. Authority version `adi-language-2026-12-21.2`.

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
| `base44/shared/adiLanguage/selectAdiLanguageGuidance.js` | Deterministic, budgeted selection for one writing task. |
| `base44/shared/adiLanguage/index.js` | The public surface. |
| `test/adi-lang01-language-authority.test.mjs` | Regression protection. |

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
3. The approved lessons matching those sections are sent, best match first, until
   their own budget is reached.

**The budget is the ceiling, not the catalogue.** A lesson or subject that does not
fit is simply not sent; it stays available to a task it does fit. That is what lets
the library grow substantially without the prompt growing with it.

| Document | Subject budget | Lesson budget | Max subjects | Max lessons |
|---|---|---|---|---|
| Client Proposal | 9,000 chars | 3,200 chars | 10 | 3 |
| Report Design Intent | 5,200 chars | 2,400 chars | 6 | 3 |

### Measured contribution

Measured against a representative prompt carrying a 180,000-character evidence
pack, with the full proposal section set:

| Document | ADI Language block | Baseline prompt | Growth | Subjects sent | Lessons sent |
|---|---|---|---|---|---|
| Client Proposal | 13,142 chars | 340,334 chars | **3.9 %** | 01, 05, 14, 16, 06, 07, 08, 10, 03, 09 | 005, 010, 013 |
| Report Design Intent | 9,525 chars | 289,464 chars | **3.3 %** | 01, 05, 14, 16, 02, 03 | 001, 002 |

No provider call, generation stage, output section or storage schema is added. The
block is composed into the prompt and nowhere else.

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

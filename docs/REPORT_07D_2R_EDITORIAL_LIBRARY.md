# REPORT-07D.2R — Commercial editorial library

**Status:** implementation complete, editorial acceptance outstanding.
**Scope:** the Technical Report's ADI Design Highlights commentary, the System &
Products introduction, and the Design Intent commercial path.
**Not in scope:** engineering calculations, RP22 grading, dealer projects,
persistence, permissions, publication.

This document is the review surface. Every paragraph below is printed exactly as
the application produces it. Review and approve copy here, by reference, rather
than in a generated report.

Paragraph references are stable: **SR** Spatial Resolution, **DR** Dynamic Range,
**TM** Timbre Matching, **SP** System & Products. A reference identifies one
paragraph for the life of this standard; a correction replaces the text at that
reference and leaves the reference unchanged.

---

## 1. How a paragraph is selected

1. The page selects, for each pillar, up to four parameter results, strongest and
   highest-weighted first. That selection is unchanged and is not editorial.
2. Each pillar holds an ordered list of complete paragraphs, each with an
   eligibility condition read from those same selected results.
3. The candidate matching the pillar's **leading** (strongest, highest-weighted)
   parameter is tried first; the remaining candidates are then tried in their
   listed order.
4. The first eligible paragraph is printed, whole. Nothing is joined.
5. Only two facts are substituted at runtime, both read from the design's own
   published schedule: the stated subwoofer quantity, and the number of seating
   rows an individual result was assessed across.
6. If no candidate is eligible, the pillar carries **no commercial commentary**.
   The page prints the pillar's results and its overview row with no sentence at
   all. A pillar is never given a sentence announcing that it has no strength.

Substitution vocabulary (never invented, never a model name):

| Fact | Value | Phrase |
|---|---|---|
| Subwoofer quantity | 1 | the single subwoofer / the subwoofer |
| | 2 | the twin subwoofers / the twin-subwoofer system |
| | 3 or more | four dedicated subwoofers / the four-subwoofer system |
| Assessed rows | 2 | both seating rows |
| | 3 or more | all three seating rows |
| | 1 | the seating |

Authority: `src/components/report/projectReport/adiPillarCommentary.js`.
Selection: `src/components/report/projectReport/adiPillarHighlights.js`.

---

## 2. Spatial Resolution — positioning, movement and immersion

**SR-1 — Overhead placement**
Eligibility: the strongest selected result among the overhead parameters (P9, P10)
is Level 3 or above.

> Effects that belong above the listener arrive from above. The overhead
> loudspeakers are placed and matched so that rain, aircraft and the height layer
> of a modern soundtrack have a position of their own in the room rather than
> being pulled towards the screen, and that sense of height holds across the
> seating.

**SR-2 — Surround placement**
Eligibility: the strongest selected result among the surround parameters (P5, P6,
P11) is Level 3 or above.

> The soundtrack is not confined to the picture. The surround loudspeakers are
> spaced and matched so that effects move out into the room and around the
> seating, which is what turns a well recorded mix into something you sit inside
> rather than watch.

**SR-3 — Front soundstage**
Eligibility: the strongest selected result among the front-stage parameters (P3,
P4, P7) is Level 3 or above. Two optional clauses: a wides clause when P7 is
Level 3 or above, and a seating clause when the front-stage result was assessed
across two or more rows.

> The front of the room is where a soundtrack does most of its work. The screen
> loudspeakers are placed so that dialogue stays anchored to the picture and the
> front stage holds together across the width of the screen. [wides: , with
> dedicated wide loudspeakers carrying the soundtrack out towards the side walls.]
> [rows: The same balance holds across both seating rows, so dialogue stays
> centred wherever you sit.]

**SR-4 — Layout**
Eligibility: any selected spatial result is Level 2 or above. This is the
fallback: it states what the room offers without claiming precision the placement
results do not support. Channel count alone never selects a precision claim.

> This design places loudspeakers around the seating rather than at the front
> alone. That gives effects somewhere to go when the soundtrack moves away from
> the picture, which is what separates a cinema from a large television.

---

## 3. Dynamic Range — scale, contrast and impact

Never a description of sound moving around the room. Never a comparison of the
maximum output of two loudspeaker groups.

**DR-1 — Contrast and weight**
Eligibility: P12 or P13 is Level 4.

> Film soundtracks change level constantly, often moving from a quiet exchange of
> dialogue to a full action sequence within a few seconds, and this system is
> specified to follow that contrast rather than flatten it. The screen
> loudspeakers and {subwoofer phrase} give the design the output to reproduce
> demanding transient effects and the full weight of a film score, with the bass
> handled by loudspeakers specified for that job alone.

**DR-2 — Scale**
Eligibility: P12 or P13 is Level 3.

> Film soundtracks ask for considerable changes in level, from the quietest
> dialogue to the full weight of an action sequence, and this system is specified
> to reproduce that range. The screen loudspeakers carry the front of the
> soundtrack and {subwoofer phrase} give the low end the weight the score and
> effects need.

**DR-3 — Capability**
Eligibility: any selected dynamic result is Level 3 or above.

> This system is specified to handle the demands of a modern soundtrack, so loud
> passages and deep effects are reproduced with the weight the mix asks for rather
> than being held back. The subwoofers are there to give the low end a foundation
> of its own, which is what carries the excitement of a big sequence.

**DR-4 — Range at ordinary listening levels**
Eligibility: any selected dynamic result is Level 2 or above. The modest case: it
states what the system does at ordinary levels and claims nothing more.

> This system covers the range of levels the room needs at ordinary listening
> levels, reproducing the contrast between quiet dialogue and the louder passages
> of a soundtrack. The screen loudspeakers carry the front of the soundtrack and
> {subwoofer phrase} give the low end its own weight.

---

## 4. Timbre Matching — naturalness and consistency

The bass paragraphs state **predicted seat-to-seat consistency**, which is what the
bass assessment provides. The coverage paragraphs stay on tonal character, which is
what the coverage assessment provides. The two are never blended.

**TM-1 — Bass across seating rows**
Eligibility: P20 is Level 3 or above **and** the result was assessed across two or
more rows. A single-row design can never select this paragraph.

> Achieving consistent bass across two seating rows is one of the more demanding
> aspects of designing a cinema of this kind. The predicted results for this room
> are particularly encouraging, with both rows benefiting from the depth and
> consistency of {subwoofer system phrase}.

**TM-2 — Bass consistency across the seating**
Eligibility: P20 is Level 3 or above (single-row designs select this instead).

> The predicted bass response holds its depth and consistency across the seating,
> so the low end of the soundtrack stays even from seat to seat instead of
> favouring one position in the room. That evenness is what lets a deep effect
> land with the same weight wherever you are sitting.

**TM-3 — Bass extension**
Eligibility: P18 is Level 3 or above.

> The bass system reaches down into the lowest octaves of a soundtrack, so the
> deepest effects and the foundation of a score are reproduced rather than
> implied. That depth is what gives an explosion its weight and a large orchestra
> its solidity.

**TM-4 — Tonal character**
Eligibility: P17 is Level 3 or above. The seating clause appears only when the
result was assessed across two or more rows.

> Voices stay natural as the soundtrack moves from the screen to the surrounds and
> overhead. The loudspeakers hold a consistent tonal character across {the seating
> | both seating rows | all three seating rows}, so a voice or an instrument keeps
> its own sound as the mix passes it between channels.

**TM-5 — Character**
Eligibility: any selected timbre result is Level 2 or above. The modest case.

> The loudspeakers share a consistent tonal character, so the soundtrack keeps its
> balance as it moves between the screen, the surrounds and the overheads. That
> consistency is what keeps a voice sounding like the same person from one side of
> the room to the other.

---

## 5. Design Intent — deterministic and provider paths

The Design Intent narrative is **provider-generated** when the narrative capability
is available. It is not a paragraph library, and this document does not present it
as one. Its deterministic elements are:

- **The brief.** `base44/shared/reportDesignIntent/designIntentBrief.js` sets the
  section's purpose, evidence rules, prohibited wording and word limit.
- **The commercial authority.** `base44/shared/reportCommercialWritingAuthority.js`
  supplies the opening's commercial voice and its precedence over design-review
  guidance.
- **The deterministic fallback.** When no narrative is available,
  `designIntentAuthority.js` falls back to the deterministic opening composed by
  `projectReportSummaryOpening.js` from the project's own published facts: room,
  seating, configuration and the specified system. That paragraph is assembled
  from the project's values, so it cannot be presented as fixed text here; its
  composition rules are the authority, and it invents nothing.
- **The reuse rule.** Reopening an unchanged design reuses the accepted narrative
  and calls no provider. A deliberate regeneration writes with the current
  authority even when the engineering fingerprint is unchanged.
- **Authorised dealer edits.** Dealer-edited copy is preserved and distinguished
  from automatically generated copy.

There is no fixed fallback paragraph set to approve. If a fixed set is wanted, it
must be authored deliberately; it does not exist today, and the deterministic
opening above is the whole of the deterministic path.

---

## 6. System & Products introduction

Three sentences, each conditional on the design's own schedule. Nothing is claimed
for performance.

**SP-1 — Role sentence (always present when the schedule states products)**
> Each model is chosen for the job it does here: {roles}.

Roles, in order, as the schedule records them: *screen loudspeakers for dialogue
and on-screen effects*; *surrounds that carry the action beyond the picture*;
*overheads that place effects above the audience*; *subwoofers that give the low
end a system of its own*.

**SP-2 — Dedicated-channel sentence**
Eligibility: the schedule states screen loudspeakers, surrounds, overheads **and**
subwoofers.
> Every channel in the room is served by its own dedicated Artcoustic loudspeaker,
> so a soundtrack is reproduced across the whole space rather than concentrated at
> the screen.

**SP-3 — Front and rear bass sentence**
Eligibility: the schedule's own subwoofer wording states **both** front and rear
deployment. Quantity alone never selects it.
> Distributing the subwoofers between the front and the rear is a recognised way to
> address the room's own low-frequency behaviour rather than relying on one
> position.

### Rendered options

**Full dedicated system, front and rear bass**
> Each model is chosen for the job it does here: screen loudspeakers for dialogue
> and on-screen effects, surrounds that carry the action beyond the picture,
> overheads that place effects above the audience and subwoofers that give the low
> end a system of its own. Every channel in the room is served by its own dedicated
> Artcoustic loudspeaker, so a soundtrack is reproduced across the whole space
> rather than concentrated at the screen. Distributing the subwoofers between the
> front and the rear is a recognised way to address the room's own low-frequency
> behaviour rather than relying on one position.

**Full dedicated system, front bass only**
> Each model is chosen for the job it does here: screen loudspeakers for dialogue
> and on-screen effects, surrounds that carry the action beyond the picture,
> overheads that place effects above the audience and subwoofers that give the low
> end a system of its own. Every channel in the room is served by its own dedicated
> Artcoustic loudspeaker, so a soundtrack is reproduced across the whole space
> rather than concentrated at the screen.

**Screen and surrounds, front bass only**
> Each model is chosen for the job it does here: screen loudspeakers for dialogue
> and on-screen effects, surrounds that carry the action beyond the picture and
> subwoofers that give the low end a system of its own.

**Screen only, one subwoofer**
> Each model is chosen for the job it does here: screen loudspeakers for dialogue
> and on-screen effects and subwoofers that give the low end a system of its own.

**No products stated** — nothing is printed.

---

## 7. The eight review fixtures

Each fixture is an **illustrative design stated by its own configuration**, rendered
through the real authorities. None is a dealer project.

**Osprey House is not among these fixtures.** Osprey House is a real project with
**one row of five seats**. The three-row 9.4.6 fixture below (F6) is a separate
illustrative design and must not be read as Osprey House. No multi-row observation
can be selected for Osprey House, because the row clauses require two or more
assessed rows.

### F1 — 5.1.2 compact, single row
Configuration: 5.1.2 · **1 row** · **5 seats** · **1 subwoofer**, front only · 2 overheads.

*Spatial Resolution (SR-1)*
> Effects that belong above the listener arrive from above. The overhead
> loudspeakers are placed and matched so that rain, aircraft and the height layer
> of a modern soundtrack have a position of their own in the room rather than
> being pulled towards the screen, and that sense of height holds across the
> seating.

*Dynamic Range (DR-2)*
> Film soundtracks ask for considerable changes in level, from the quietest
> dialogue to the full weight of an action sequence, and this system is specified
> to reproduce that range. The screen loudspeakers carry the front of the
> soundtrack and the single subwoofer give the low end the weight the score and
> effects need.

*Timbre Matching (TM-4)*
> Voices stay natural as the soundtrack moves from the screen to the surrounds and
> overhead. The loudspeakers hold a consistent tonal character across the seating,
> so a voice or an instrument keeps its own sound as the mix passes it between
> channels.

*System & Products:* SP-1 + SP-2.

### F2 — 5.2.4 compact, two rows
Configuration: 5.2.4 · **2 rows** · **6 seats** (3 + 3) · **2 subwoofers**, front pair · 4 overheads.

*Spatial Resolution (SR-1)* — as F1.

*Dynamic Range (DR-4)*
> This system covers the range of levels the room needs at ordinary listening
> levels, reproducing the contrast between quiet dialogue and the louder passages
> of a soundtrack. The screen loudspeakers carry the front of the soundtrack and
> the twin subwoofers give the low end its own weight.

*Timbre Matching (TM-4)*
> Voices stay natural as the soundtrack moves from the screen to the surrounds and
> overhead. The loudspeakers hold a consistent tonal character across both seating
> rows, so a voice or an instrument keeps its own sound as the mix passes it
> between channels.

*System & Products:* SP-1 + SP-2.

### F3 — 7.1.4 family, single row
Configuration: 7.1.4 · **1 row** · **7 seats** · **1 subwoofer**, front only · 4 overheads.

*Spatial Resolution (SR-2)*
> The soundtrack is not confined to the picture. The surround loudspeakers are
> spaced and matched so that effects move out into the room and around the
> seating, which is what turns a well recorded mix into something you sit inside
> rather than watch.

*Dynamic Range (DR-2)* — as F1.

*Timbre Matching (TM-4)* — single-row form, as F1.

*System & Products:* SP-1 + SP-2.

### F4 — 7.2.4 family, two rows
Configuration: 7.2.4 · **2 rows** · **8 seats** (4 + 4) · **2 subwoofers**, front pair · 4 overheads.

*Spatial Resolution (SR-1)* — as F1.

*Dynamic Range (DR-2)*
> Film soundtracks ask for considerable changes in level, from the quietest
> dialogue to the full weight of an action sequence, and this system is specified
> to reproduce that range. The screen loudspeakers carry the front of the
> soundtrack and the twin subwoofers give the low end the weight the score and
> effects need.

*Timbre Matching (TM-4)* — two-row form, as F2.

*System & Products:* SP-1 + SP-2.

### F5 — 7.2.4 family, two rows, front and rear bass
Configuration: 7.2.4 · **2 rows** · **8 seats** (4 + 4) · **4 subwoofers**, two front and two rear · 4 overheads.

*Spatial Resolution (SR-1)* — as F1.

*Dynamic Range (DR-1)*
> Film soundtracks change level constantly, often moving from a quiet exchange of
> dialogue to a full action sequence within a few seconds, and this system is
> specified to follow that contrast rather than flatten it. The screen
> loudspeakers and four dedicated subwoofers give the design the output to
> reproduce demanding transient effects and the full weight of a film score, with
> the bass handled by loudspeakers specified for that job alone.

*Timbre Matching (TM-4)* — two-row form, as F2.

*System & Products:* SP-1 + SP-2 + SP-3.

### F6 — 9.4.6 dedicated, three rows (illustrative)
Configuration: 9.4.6 · **3 rows** · **12 seats** (4 + 4 + 4) · **4 subwoofers**, two front and two rear · 6 overheads.

*Spatial Resolution (SR-1)* — as F1.

*Dynamic Range (DR-1)* — as F5.

*Timbre Matching (TM-4)*
> Voices stay natural as the soundtrack moves from the screen to the surrounds and
> overhead. The loudspeakers hold a consistent tonal character across all three
> seating rows, so a voice or an instrument keeps its own sound as the mix passes
> it between channels.

*System & Products:* SP-1 + SP-2 + SP-3.

### F7 — 9.4.6 dedicated, single row (multi-row control)
Configuration: 9.4.6 · **1 row** · **5 seats** · **2 subwoofers**, front pair · 6 overheads.
Purpose: proves that a full-capability single-row design selects no multi-row
observation.

*Spatial Resolution (SR-1)* — as F1.

*Dynamic Range (DR-1)*
> Film soundtracks change level constantly, often moving from a quiet exchange of
> dialogue to a full action sequence within a few seconds, and this system is
> specified to follow that contrast rather than flatten it. The screen
> loudspeakers and the twin subwoofers give the design the output to reproduce
> demanding transient effects and the full weight of a film score, with the bass
> handled by loudspeakers specified for that job alone.

*Timbre Matching (TM-4)* — single-row form: "across the seating", as F1.

*System & Products:* SP-1 + SP-2.

### F8 — 5.1.4 modest, single row (no qualifying result)
Configuration: 5.1.4 · **1 row** · **5 seats** · **1 subwoofer**, front only · 4 overheads · every selected result at Level 1.

*Spatial Resolution:* no commentary.
*Dynamic Range:* no commentary.
*Timbre Matching:* no commentary.

The page prints the pillar results and the overview row with no commercial
sentence. Nothing announces a shortfall.

*System & Products:* SP-1 + SP-2 (the schedule still states products; SP-1 and SP-2
make no performance claim).

---

## 8. Structural guarantees, verified

| Guarantee | Result |
|---|---|
| No multi-row observation selected for a single-row design (F1, F3, F7, F8, every pillar) | **PASS** |
| Four subwoofers with no rear deployment states no front/rear claim | **PASS** |
| Front and rear deployment wording produces the front/rear statement | **PASS** |
| A design with no qualifying result carries no commercial commentary (F8) | **PASS** |
| Subwoofer quantity phrase follows the schedule's stated quantity (1 / 2 / 4) | **PASS** |
| Three-row 9.4.6 (F6) is a separate illustrative design, not Osprey House | **Confirmed** |

---

## 9. Verification of this workstream

- **Build:** full Vite production build completed.
- **Affected suites:** 105 passed, 3 failed.
- **The three failures** are in `test/adi-editorial-action.test.mjs` (ADI finishing
  action placement, proposal Undo-marker schema, Undo-marker store). That file was
  last changed on 2026-10-19 and is untouched by this workstream: they are
  **pre-existing** and unrelated to editorial copy.
- **Manifest hashes:** two recorded hashes were stale after the earlier editorial
  consolidation. Both were verified against the intended change (the Design Intent
  now composes the report's commercial authority; the writing authority carries it)
  before being updated to the current file bytes.
- **Prompt-12 assertion:** updated to assert the same requirement against the
  contract's current wording (quiet end, demanding peaks, subwoofer impact,
  P12/P13/P14 evidence, and the rule that maximum output is never evidence of how
  finely quiet detail is resolved). No protection was removed.
- **Design Intent:** the distinction is retained throughout. Everything in this
  document is deterministic application output; provider-generated Design Intent is
  neither reproduced nor simulated here.

## 10. Separate investigation item — persistence parity

The frontend and backend copies of `designContextPersistence` differ in
**behaviour**, not formatting:

- the backend copy exports `projectContextValue`, which the frontend copy does not;
- the backend copy's `readContextRecord` takes and validates `accountId`, the
  frontend copy's does not.

This is recorded as a **separate investigation**. No persistence, permission,
account-validation or project-restoration code was changed in this editorial
workstream.

## 11. Outstanding

1. Editorial sign-off on the paragraphs above.
2. `test/adi-editorial-action.test.mjs`: three pre-existing failures, to be
   investigated separately.
3. The `designContextPersistence` parity investigation (section 10).

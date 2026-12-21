# REPORT-07D.3 — Commercial editorial library

**Status:** implementation complete. Provider-generated and issued-PDF acceptance outstanding (section 11).
**Source revision:** `25f43e449` with the REPORT-07D.3 TM-5 correction applied on top. The brief named `f42d92345` as the baseline; the working tree has since advanced to `25f43e449`, and the correction in section 2.1 is the only change carried into this revision.
**Scope:** the Technical Report's ADI Design Highlights commentary, the System & Products introduction, and the Design Intent commercial path.
**Not in scope:** engineering calculations, RP22 grading, dealer projects, persistence, permissions, publication, proposal functions, presentation suites.

This document is the review surface. Every paragraph below is printed exactly as the
application produces it. Review and approve copy here, by reference, rather than in a
generated report.

Paragraph references are stable: **SR** Spatial Resolution, **DR** Dynamic Range,
**TM** Timbre Matching, **SP** System & Products. A reference identifies one paragraph
for the life of this standard; a correction replaces the text at that reference and
leaves the reference unchanged.

Authority: `src/components/report/projectReport/adiPillarCommentary.js`.
Selection: `src/components/report/projectReport/adiPillarHighlights.js`.
Product introduction: `src/components/report/projectReport/systemProductsIntroduction.js`.

---

## 1. How a paragraph is selected

1. The page selects, for each pillar, up to four parameter results, strongest and
   highest-weighted first. That selection is unchanged and is not editorial.
2. Each pillar holds an ordered list of complete paragraphs, each with an eligibility
   condition read from those same selected results and from the design's verified
   configuration.
3. The candidate matching the pillar's **leading** (strongest, highest-weighted)
   parameter is tried first; the remaining candidates are then tried in their listed
   order.
4. The first eligible paragraph is printed, whole. Nothing is joined.
5. An assumed parameter is never evidence: a result whose state is `assumed` is
   removed before selection, and a pillar carrying no remaining result reports no
   paragraph at all.
6. If no candidate is eligible, the pillar carries **no commercial commentary**. The
   page prints the pillar's results and its overview row with no sentence at all. A
   pillar is never given a sentence announcing that it has no strength.

Which observation leads, by the pillar's leading parameter:

| Leading parameter | Observation tried first |
|---|---|
| 9, 10 | `overhead_placement` (SR-1) |
| 5, 6, 11 | `surround_placement` (SR-2) |
| 3, 4, 7 | `front_soundstage` (SR-3) |
| 12, 13 | `contrast_and_weight` (DR-1) |
| 14 | `capability` (DR-3) |
| 20 | `bass_across_rows` (TM-1) |
| 18 | `bass_extension` (TM-3) |
| 17 | `tonal_character` (TM-4) |

---

## 2. Eligibility matrix

One row per paragraph: the parameters that must carry a published result and the
minimum level each must reach, the verified configuration the paragraph needs, the
claim it makes, and what happens when that evidence is missing. Levels are RP22
Performance Levels; `requires` means every listed result must reach that level;
`either` means one of the group.

| Ref | Observation | Pillar | Requires | Either | Configuration | Claim | When missing |
|---|---|---|---|---|---|---|---|
| SR-1 | `overhead_placement` | Spatial Resolution | P9 ≥ L3, P10 ≥ L3 | | overheads installed | overhead angular spacing and level matching, held across the assessed seats | narrower observation or none |
| SR-2 | `surround_placement` | Spatial Resolution | P5 ≥ L3, P6 ≥ L3 | | surrounds installed | surround spacing and level matching, effects moving around the seating | narrower observation or none |
| SR-3 | `front_soundstage` | Spatial Resolution | P3 ≥ L3 | P7 ≥ L3 (wides clause), P4 ≥ L3 (rows clause) | screen channels installed | screen-speaker placement within the front-stage zones | narrower observation or none |
| SR-4 | `layout` | Spatial Resolution | none | | surrounds installed | loudspeakers are installed around the seating (design fact, no performance claim) | none |
| DR-1 | `contrast_and_weight` | Dynamic Range | P12 ≥ L4, P13 ≥ L4, P14 ≥ L3 | | subwoofers installed | screen, non-screen and bass output together reproducing contrast and weight | narrower observation or none |
| DR-2 | `scale` | Dynamic Range | P12 ≥ L3, P13 ≥ L3, P14 ≥ L3 | | subwoofers installed | the system reproducing the range of levels a soundtrack asks for | narrower observation or none |
| DR-3 | `capability` | Dynamic Range | P14 ≥ L3 | P12 ≥ L3 or P13 ≥ L3 | subwoofers installed | loud passages and deep effects reproduced with the weight the mix asks for | narrower observation or none |
| DR-4 | `range` | Dynamic Range | P12 ≥ L2, P14 ≥ L2 | | subwoofers installed | the design reproducing the contrast between quiet dialogue and louder passages (never an assumed listening requirement) | none |
| TM-1 | `bass_across_rows` | Timbre Matching | P18 ≥ L3, P20 ≥ L3, assessed rows ≥ 2 | | subwoofers installed | predicted depth and consistency of bass across two or more seating rows | TM-2, TM-3 or none |
| TM-2 | `bass_consistency` | Timbre Matching | P20 ≥ L3 | | | predicted seat-to-seat bass consistency only | none |
| TM-3 | `bass_extension` | Timbre Matching | P18 ≥ L3 | | subwoofers installed | bass extension into the lowest octaves | none |
| TM-4 | `tonal_character` | Timbre Matching | P17 ≥ L3 | | surrounds installed | the assessed coverage of the non-screen group reaching the seating (never tonal equivalence between loudspeakers) | TM-5 or none |
| TM-5 | `character` | Timbre Matching | none | | three screen channels of one verified model | three identical screen loudspeakers, verified by model and quantity in the schedule (design fact: no parameter result and no surround installation required) | none |

### 2.1 The REPORT-07D.3 correction to TM-5

TM-5 previously required `surrounds >= 1 && frontThree && P17 >= L2`. Three identical
screen loudspeakers is a verified configuration fact: the coverage assessment (P17)
does not establish it and surround installation does not withhold it, so neither may
be an eligibility dependency.

TM-5 now requires the configuration fact alone. Preserved unchanged:

- **Model and quantity are still verified.** Exactly three screen channels, and every
  one of them the same stated model, read from the design's own schedule. Three
  channels of two different models, or four channels of one model, do not qualify.
- **Pillar selection is unchanged.** TM-5 remains a Timbre Matching observation and is
  still tried after TM-1 to TM-4, so a design whose own evidence establishes
  consistency, extension or coverage is still described by that evidence first.
- **The pillar's evidence discipline is unchanged.** Selection reports no paragraph
  unless the pillar carries at least one published, non-assumed result, so a design
  with nothing assessed in this pillar still stays silent.
- **The claim is unchanged.** It measures nothing, and asserts no tonal equivalence
  between any loudspeakers.

### 2.2 Parameters that carry no pillar paragraph

Complete for P1 to P21, so every parameter has a stated position.

| Parameter | Position |
|---|---|
| P1 | distance to nearest wall: no commercial observation exists for it |
| P2 | discrete speaker count: channel count is never proof of precision |
| P8 | assumed parameter: never commercial evidence |
| P11 | surround zone position: supports no spacing or matching claim; SR-4 states the layout only |
| P15 | assumed parameter: never commercial evidence |
| P16 | no dedicated pillar paragraph: the screen-group tonal result is stated by the Design Intent and the product narrative where the published result supports it |
| P19 | no dedicated pillar paragraph: the reference-seat bass result is stated by the Design Intent where the published result supports it |
| P21 | assumed parameter: never commercial evidence |

P16 and P19 keep their published pillar classification (P16 Dynamic Range, P19 Timbre
Matching), keep appearing in that pillar's result list on the page, and remain
available to the Design Intent and the product narrative at their published scope.
Neither is forced into a pillar paragraph it does not substantiate. Both remain in the
report evidence priority.

---

## 3. The paragraph library

Every paragraph below is complete and printed verbatim. Braces mark the only
runtime substitutions, listed in section 4.

### Spatial Resolution

**SR-1 — overhead placement**
> Effects that belong above the listener arrive from above. The overhead loudspeakers
> are placed and matched so that rain, aircraft and the height layer of a modern
> soundtrack have a position of their own in the room rather than being pulled towards
> the screen, and that sense of height holds across the seating.

**SR-2 — surround placement**
> The soundtrack is not confined to the picture. The surround loudspeakers are spaced
> and matched so that effects move out into the room and around the seating, which is
> what turns a well recorded mix into something you sit inside rather than watch.

**SR-3 — front soundstage**
> The front of the room is where a soundtrack does most of its work. The screen
> loudspeakers are placed so that dialogue stays anchored to the picture and the front
> stage holds together across the width of the screen. [wides clause] [rows clause]

Wides clause, when P7 ≥ L3 and the design's own format installs front wides:
> , with dedicated wide loudspeakers carrying the soundtrack out towards the side walls.

Rows clause, when P4 ≥ L3 and screen-channel matching was assessed across two or more
rows:
> The same balance holds across both seating rows, so dialogue stays centred wherever
> you sit.

**SR-4 — layout**
> This design places loudspeakers around the seating rather than at the front alone.
> That gives effects somewhere to go when the soundtrack moves away from the picture,
> which is what separates a cinema from a large television.

### Dynamic Range

**DR-1 — contrast and weight**
> Film soundtracks change level constantly, often moving from a quiet exchange of
> dialogue to a full action sequence within a few seconds, and this system is specified
> to follow that contrast rather than flatten it. The screen loudspeakers and
> {subwoofer phrase} give the design the output to reproduce demanding transient
> effects and the full weight of a film score, with the bass handled by loudspeakers
> specified for that job alone.

**DR-2 — scale**
> Film soundtracks ask for considerable changes in level, from the quietest dialogue to
> the full weight of an action sequence, and this system is specified to reproduce that
> range. The screen loudspeakers carry the front of the soundtrack and
> {subwoofer phrase} give the low end the weight the score and effects need.

**DR-3 — capability**
> This system is specified to handle the demands of a modern soundtrack, so loud
> passages and deep effects are reproduced with the weight the mix asks for rather than
> being held back. The subwoofers are there to give the low end a foundation of its
> own, which is what carries the excitement of a big sequence.

**DR-4 — range**
> This system reproduces the contrast at the heart of a film soundtrack, between quiet
> dialogue and the louder passages around it. The screen loudspeakers carry the front
> of the soundtrack and {subwoofer phrase} give the low end its own weight.

DR-4 states the design's own contrast. It never asserts the customer's intended
listening level, never asserts that a requirement has been met, and never uses the word
"ordinary listening".

### Timbre Matching

**TM-1 — bass across rows**
> Achieving consistent bass across {two seating rows | three seating rows} is one of
> the more demanding aspects of designing a cinema of this kind. The predicted results
> for this room are particularly encouraging, with {both rows | all three rows}
> benefiting from the depth and consistency of {subwoofer system phrase}.

**TM-2 — bass consistency**
> The predicted bass response holds its consistency across the seating, so the low end
> of the soundtrack stays even from seat to seat instead of favouring one position in
> the room. That evenness is what keeps the bass balanced wherever you are sitting.

**TM-3 — bass extension**
> The bass system reaches down into the lowest octaves of a soundtrack, so the deepest
> effects and the foundation of a score are reproduced rather than implied. That depth
> is what gives an explosion its weight and a large orchestra its solidity.

**TM-4 — tonal character**
> The {surround | surround and overhead} loudspeakers are arranged so that their
> coverage extends across {the seating | both seating rows | all three seating rows}
> rather than being concentrated towards one part of the room. That coverage is
> assessed seat by seat, so what arrives from the side of the room is a considered part
> of the design rather than a by-product of where the loudspeakers happened to fit.

TM-4 states coverage. It claims no tonal equivalence between loudspeakers, no identical
character between channels, and no measured whole-system matching.

**TM-5 — character**
> The three screen loudspeakers are the same model, so the front of the soundtrack is
> reproduced by an identical set of drivers from the left of the screen to the right.
> Keeping the front three identical is the conventional arrangement for a cinema, and
> it is what allows the front stage to be designed as a single continuous presentation
> rather than three separate loudspeakers.

TM-5 states a configuration fact verified from the schedule. It measures nothing.

---

## 4. Permitted substitutions

Two facts are substituted into the pillar paragraphs, both read from the design's own
published schedule. Nothing else is substituted, no model name is ever printed, and no
value is invented.

| Fact | Value | Substitution |
|---|---|---|
| Subwoofer quantity (`{subwoofer phrase}`) | 1 | the single subwoofer |
| | 2 | the twin subwoofers |
| | 3 or more | four dedicated subwoofers (number in words) |
| Subwoofer quantity (`{subwoofer system phrase}`) | 1 | the subwoofer |
| | 2 | the twin-subwoofer system |
| | 3 or more | the four-subwoofer system (number in words) |
| Assessed rows | 2 | both seating rows / both rows |
| | 3 or more | all three seating rows / all three rows |
| | 1 | the seating |
| Non-screen group (`{surround \| surround and overhead}`) | overheads installed | surround and overhead |
| | no overheads | surround |

Conditions:

- The subwoofer phrases appear only where subwoofers are installed and the paragraph's
  own output evidence (P14) supports a bass statement. A design with no subwoofers
  never reaches them.
- The row phrases appear only where the parameter named by the paragraph was assessed
  across that many rows. A single-row design is never given a multi-row phrase, and
  TM-1 is never selected for a single-row design.
- The layer phrase follows the installed channels the schedule states.

---

## 5. Design Intent — deterministic and provider paths

The Design Intent narrative is **provider-generated** when the narrative capability is
available. It is not a paragraph library, and this document does not present it as one.
Its deterministic elements are:

- **The brief.** `base44/shared/reportDesignIntent/designIntentBrief.js` sets the
  section's purpose, evidence rules, prohibited wording and word limit.
- **The commercial authority.** `base44/shared/reportCommercialWritingAuthority.js`
  supplies the opening's commercial voice and its precedence over design-review
  guidance.
- **The deterministic fallback.** When no narrative is available,
  `designIntentAuthority.js` falls back to the deterministic opening composed by
  `projectReportSummaryOpening.js` from the project's own published facts: room,
  seating, configuration and the specified system. That paragraph is assembled from the
  project's values, so it cannot be presented as fixed text here; its composition rules
  are the authority, and it invents nothing.
- **The reuse rule.** Reopening an unchanged design reuses the accepted narrative and
  calls no provider. A deliberate regeneration writes with the current authority even
  when the engineering fingerprint is unchanged.
- **Authorised dealer edits.** Dealer-edited copy is preserved and distinguished from
  automatically generated copy.

There is no fixed fallback paragraph set to approve. If a fixed set is wanted, it must
be authored deliberately; it does not exist today, and the deterministic opening above
is the whole of the deterministic path.

---

## 6. System & Products introduction

Three sentences, each conditional on the design's own schedule. Nothing is claimed for
performance, and two designs with identical schedules are described identically.

**SP-1 — Role sentence (always present when the schedule states products)**
> Each model is chosen for the job it does here: {roles}.

Roles, in order, as the schedule records them: *screen loudspeakers for dialogue and
on-screen effects*; *surrounds that carry the action beyond the picture*; *overheads
that place effects above the audience*; *subwoofers that give the low end a system of
its own*.

**SP-2 — Dedicated-channel sentence**
Eligibility: the schedule states screen loudspeakers, surrounds, overheads **and**
subwoofers.
> Every channel in the room is served by its own dedicated Artcoustic loudspeaker, so a
> soundtrack is reproduced across the whole space rather than concentrated at the
> screen.

**SP-3 — Front and rear bass sentence**
Eligibility: the schedule's own subwoofer wording states **both** front and rear
deployment. Quantity alone never selects it.
> Distributing the subwoofers between the front and the rear is a recognised way to
> address the room's own low-frequency behaviour rather than relying on one position.

### Rendered options

**Full dedicated system, front and rear bass**
> Each model is chosen for the job it does here: screen loudspeakers for dialogue and
> on-screen effects, surrounds that carry the action beyond the picture, overheads that
> place effects above the audience and subwoofers that give the low end a system of its
> own. Every channel in the room is served by its own dedicated Artcoustic loudspeaker,
> so a soundtrack is reproduced across the whole space rather than concentrated at the
> screen. Distributing the subwoofers between the front and the rear is a recognised
> way to address the room's own low-frequency behaviour rather than relying on one
> position.

**Full dedicated system, front bass only**
> Each model is chosen for the job it does here: screen loudspeakers for dialogue and
> on-screen effects, surrounds that carry the action beyond the picture, overheads that
> place effects above the audience and subwoofers that give the low end a system of its
> own. Every channel in the room is served by its own dedicated Artcoustic loudspeaker,
> so a soundtrack is reproduced across the whole space rather than concentrated at the
> screen.

**Screen and surrounds, front bass only**
> Each model is chosen for the job it does here: screen loudspeakers for dialogue and
> on-screen effects, surrounds that carry the action beyond the picture and subwoofers
> that give the low end a system of its own.

**Screen only, one subwoofer**
> Each model is chosen for the job it does here: screen loudspeakers for dialogue and
> on-screen effects and subwoofers that give the low end a system of its own.

**No products stated** — nothing is printed.

---

## 7. The eight review fixtures

Each fixture is an **illustrative design stated by its own configuration**, rendered
through the real authorities. None is a dealer project. Osprey House is not among these
fixtures.

| Fixture | Design | Format | Rows | Seats | Subwoofers | Deployment |
|---|---|---|---|---|---|---|
| F1 | compact, single row | 5.1.2 | 1 | 5 | 1 | front only |
| F2 | compact, two rows | 5.2.4 | 2 | 6 | 2 | front pair |
| F3 | family, single row | 7.1.4 | 1 | 7 | 1 | front only |
| F4 | family, two rows | 7.2.4 | 2 | 8 | 2 | front pair |
| F5 | family, two rows, front and rear bass | 7.2.4 | 2 | 8 | 4 | front and rear |
| F6 | dedicated, three rows | 9.4.6 | 3 | 12 | 4 | front and rear |
| F7 | dedicated, single row (multi-row control) | 9.2.4 | 1 | 5 | 2 | front pair |
| F8 | modest, single row (no qualifying result) | 5.1.4 | 1 | 5 | 1 | front only |

Corrected in this revision: **F7 is a 9.2.4 design with two subwoofers**. Its format
states two subwoofer channels, which matches its deployment. The earlier 9.4.6 figure
for F7 was a fixture inconsistency and is withdrawn.

### 7.1 Fixture outputs

**F1 — 5.1.2 compact, single row (1 subwoofer, front only)**

SR-1
> Effects that belong above the listener arrive from above. The overhead loudspeakers
> are placed and matched so that rain, aircraft and the height layer of a modern
> soundtrack have a position of their own in the room rather than being pulled towards
> the screen, and that sense of height holds across the seating.

DR-2
> Film soundtracks ask for considerable changes in level, from the quietest dialogue to
> the full weight of an action sequence, and this system is specified to reproduce that
> range. The screen loudspeakers carry the front of the soundtrack and the single
> subwoofer give the low end the weight the score and effects need.

TM-4
> The surround and overhead loudspeakers are arranged so that their coverage extends
> across the seating rather than being concentrated towards one part of the room. That
> coverage is assessed seat by seat, so what arrives from the side of the room is a
> considered part of the design rather than a by-product of where the loudspeakers
> happened to fit.

**F2 — 5.2.4 compact, two rows (2 subwoofers, front pair)**

SR-1
> Effects that belong above the listener arrive from above. The overhead loudspeakers
> are placed and matched so that rain, aircraft and the height layer of a modern
> soundtrack have a position of their own in the room rather than being pulled towards
> the screen, and that sense of height holds across the seating.

DR-4
> This system reproduces the contrast at the heart of a film soundtrack, between quiet
> dialogue and the louder passages around it. The screen loudspeakers carry the front of
> the soundtrack and the twin subwoofers give the low end its own weight.

TM-4
> The surround and overhead loudspeakers are arranged so that their coverage extends
> across both seating rows rather than being concentrated towards one part of the room.
> That coverage is assessed seat by seat, so what arrives from the side of the room is a
> considered part of the design rather than a by-product of where the loudspeakers
> happened to fit.

**F3 — 7.1.4 family, single row (1 subwoofer, front only)**

SR-2
> The soundtrack is not confined to the picture. The surround loudspeakers are spaced
> and matched so that effects move out into the room and around the seating, which is
> what turns a well recorded mix into something you sit inside rather than watch.

DR-2
> Film soundtracks ask for considerable changes in level, from the quietest dialogue to
> the full weight of an action sequence, and this system is specified to reproduce that
> range. The screen loudspeakers carry the front of the soundtrack and the single
> subwoofer give the low end the weight the score and effects need.

TM-4
> The surround and overhead loudspeakers are arranged so that their coverage extends
> across the seating rather than being concentrated towards one part of the room. That
> coverage is assessed seat by seat, so what arrives from the side of the room is a
> considered part of the design rather than a by-product of where the loudspeakers
> happened to fit.

**F4 — 7.2.4 family, two rows (2 subwoofers, front pair)**

SR-1
> Effects that belong above the listener arrive from above. The overhead loudspeakers
> are placed and matched so that rain, aircraft and the height layer of a modern
> soundtrack have a position of their own in the room rather than being pulled towards
> the screen, and that sense of height holds across the seating.

DR-2
> Film soundtracks ask for considerable changes in level, from the quietest dialogue to
> the full weight of an action sequence, and this system is specified to reproduce that
> range. The screen loudspeakers carry the front of the soundtrack and the twin
> subwoofers give the low end the weight the score and effects need.

TM-4
> The surround and overhead loudspeakers are arranged so that their coverage extends
> across both seating rows rather than being concentrated towards one part of the room.
> That coverage is assessed seat by seat, so what arrives from the side of the room is a
> considered part of the design rather than a by-product of where the loudspeakers
> happened to fit.

**F5 — 7.2.4 family, two rows, front and rear bass (4 subwoofers)**

SR-1
> Effects that belong above the listener arrive from above. The overhead loudspeakers
> are placed and matched so that rain, aircraft and the height layer of a modern
> soundtrack have a position of their own in the room rather than being pulled towards
> the screen, and that sense of height holds across the seating.

DR-1
> Film soundtracks change level constantly, often moving from a quiet exchange of
> dialogue to a full action sequence within a few seconds, and this system is specified
> to follow that contrast rather than flatten it. The screen loudspeakers and four
> dedicated subwoofers give the design the output to reproduce demanding transient
> effects and the full weight of a film score, with the bass handled by loudspeakers
> specified for that job alone.

TM-4
> The surround and overhead loudspeakers are arranged so that their coverage extends
> across both seating rows rather than being concentrated towards one part of the room.
> That coverage is assessed seat by seat, so what arrives from the side of the room is a
> considered part of the design rather than a by-product of where the loudspeakers
> happened to fit.

**F6 — 9.4.6 dedicated, three rows (4 subwoofers, front and rear)**

SR-1
> Effects that belong above the listener arrive from above. The overhead loudspeakers
> are placed and matched so that rain, aircraft and the height layer of a modern
> soundtrack have a position of their own in the room rather than being pulled towards
> the screen, and that sense of height holds across the seating.

DR-1
> Film soundtracks change level constantly, often moving from a quiet exchange of
> dialogue to a full action sequence within a few seconds, and this system is specified
> to follow that contrast rather than flatten it. The screen loudspeakers and four
> dedicated subwoofers give the design the output to reproduce demanding transient
> effects and the full weight of a film score, with the bass handled by loudspeakers
> specified for that job alone.

TM-4
> The surround and overhead loudspeakers are arranged so that their coverage extends
> across all three seating rows rather than being concentrated towards one part of the
> room. That coverage is assessed seat by seat, so what arrives from the side of the
> room is a considered part of the design rather than a by-product of where the
> loudspeakers happened to fit.

**F7 — 9.2.4 dedicated, single row (2 subwoofers, front pair)**

SR-1
> Effects that belong above the listener arrive from above. The overhead loudspeakers
> are placed and matched so that rain, aircraft and the height layer of a modern
> soundtrack have a position of their own in the room rather than being pulled towards
> the screen, and that sense of height holds across the seating.

DR-1
> Film soundtracks change level constantly, often moving from a quiet exchange of
> dialogue to a full action sequence within a few seconds, and this system is specified
> to follow that contrast rather than flatten it. The screen loudspeakers and the twin
> subwoofers give the design the output to reproduce demanding transient effects and the
> full weight of a film score, with the bass handled by loudspeakers specified for that
> job alone.

TM-4
> The surround and overhead loudspeakers are arranged so that their coverage extends
> across the seating rather than being concentrated towards one part of the room. That
> coverage is assessed seat by seat, so what arrives from the side of the room is a
> considered part of the design rather than a by-product of where the loudspeakers
> happened to fit.

**F8 — 5.1.4 modest, single row (1 subwoofer, front only, no qualifying result)**

Spatial Resolution: no commentary. Dynamic Range: no commentary. Timbre Matching: no
commentary. The pillar pages print their results and overview rows with no commercial
sentence, exactly as section 1.6 requires.

### 7.2 System & Products in the fixtures

F1 to F4 and F7 render the full dedicated system with front bass only. F5 and F6 render
the same introduction followed by SP-3, because their schedules state both front and
rear deployment. F8 renders SP-1 with SP-2, as it states screen, surround, overhead and
subwoofer groups.

---

## 8. Verification results

Run against `25f43e449` with the section 2.1 correction applied.

| Check | Result |
|---|---|
| `src/test/report07d3-commercial-claim-evidence.test.mjs` | 113 passed, 0 failed |
| `src/test/report07d2-commercial-editorial.test.mjs` | 27 passed, 0 failed |
| `test/design-intent-writing-contract.test.mjs` | 20 passed, 0 failed |
| `test/permanent-requirements-guard.test.mjs` | 11 passed, 0 failed |
| `src/test/report07c3-published-result-authority.test.mjs` | 7 passed, 0 failed |
| Editorial fixture harness (`src/scripts/report07d2r-editorial-library.mjs`) | 8 fixtures, 16 structural checks, 0 failures |
| Production build (`vite build`) | completed, no errors |

Structural checks passing in the harness:

1. F1 single row: no multi-row observation in Spatial Resolution, Dynamic Range or
   Timbre Matching.
2. F3 single row: the same, in all three pillars.
3. F7 single row: the same, in all three pillars.
4. F8 single row: the same, in all three pillars.
5. Four subwoofers with no rear deployment states no front/rear claim.
6. Front and rear deployment wording produces the front/rear statement.
7. A design with no qualifying result carries no commercial commentary.
8. F7 states a format whose subwoofer count matches its deployment.

### 8.1 Narrow regression added for the TM-5 correction

`REPORT-07D.3 · the identical-front-three observation needs neither a coverage result
nor installed surrounds` asserts, with no P17 result present and no surrounds or
overheads installed:

- three screen channels of one model still select TM-5;
- four channels of one model still select nothing;
- a Timbre pillar carrying no published result at all still reports nothing.

The suite's isolated single-parameter sweep now records TM-5 as the Timbre Matching
floor for any published result, with TM-1 to TM-4 still selected ahead of it wherever
their own evidence reaches them.

---

## 9. REPORT-07B — recorded pre-existing presentation failures

Recorded here for subsequent presentation acceptance. Not investigated in this
workstream, and their assertions are unchanged.

`src/test/project-report-presentation-fixes.test.mjs` reports 8 passed and 5 failed on
all three revisions independently measured:

| Revision | Result |
|---|---|
| `4ab252e05` | 8 passed, 5 failed |
| `f42d92345` | 8 passed, 5 failed |
| `25f43e449` | 8 passed, 5 failed |

The same five failures and identical page measurements are present in all three,
including the revision before REPORT-07D, so they are pre-existing. The five failing
assertions concern the older highlights page's five-group page budget and composition,
which reads neither the pillar commentary nor the corrected evidence paths.

---

## 10. Editorial rules this library obeys

- A commercial observation is supported only by the specific engineering result or
  verified design fact that establishes its own subject. Pillar membership is not
  evidence.
- A combined claim requires evidence for every component it names; otherwise a narrower
  observation is selected, or none.
- A claim naming a channel group requires the group to be installed. Product role
  presence alone never establishes channel allocation.
- A claim of three identical screen loudspeakers requires verified identical-product
  evidence from the schedule.
- A front and rear bass statement requires deployment evidence, never quantity alone.
- Multi-row commentary is never selected for a single-row design.
- P17 is coverage evidence only, never proof of measured tonal matching.
- P15, P8 and P21 are assumed parameters and are never commercial evidence.
- Copy states design strengths and their cinema-experience benefit. It repeats no
  parameter number, grade or level, and it never announces a shortfall.

---

## 11. Outstanding acceptance

1. **Provider-generated Design Intent.** The deterministic path is documented and
   exercised. The provider-generated path needs a deliberate regeneration against a
   real design with the narrative capability available, then editorial review of the
   returned copy. No provider call was made in this workstream.
2. **Issued PDF.** Acceptance requires review of the exported Technical Report, not
   component output: ADI Design Highlights page fit, physical point sizes, RP22 pill
   parity between screen and print, and the complete document's page-fit verification.
   The issued-document path is unchanged by this workstream.

No publication. No live project changes.

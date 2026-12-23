# ADI Knowledge — master reference

**ADI-KNOW-03 · Writer integration · 21 December 2026 · Prepared for human review**

| | |
|---|---|
| Accepted implementation checkpoint | `e9f8a00aa0e3a0b96586c54a13be82333f852261` |
| Editorial authority | `adi-language-2026-12-21.5` |
| Writer scope | Client Proposal and Technical Report Design Intent. See section 12. |
| Status | Selected principles inform explanation only. No claim is authorised by this reference. |

---

## Contents

1. [Where ADI Knowledge sits](#1-where-adi-knowledge-sits)
2. [Classification](#2-classification)
3. [How to read a record](#3-how-to-read-a-record)
4. [Source inventory](#4-source-inventory)
5. [Part A — cinema design knowledge](#5-part-a--cinema-design-knowledge)
6. [Part B — Artcoustic technology](#6-part-b--artcoustic-technology)
7. [Part C — individual product knowledge](#7-part-c--individual-product-knowledge)
8. [Part D — experienced designer judgement](#8-part-d--experienced-designer-judgement)
9. [Claim qualification register](#9-claim-qualification-register)
10. [Engineering scope separation](#10-engineering-scope-separation)
11. [Writing and language observations](#11-writing-and-language-observations)
12. [Writer integration](#12-writer-integration)
13. [Missing sources and questions for the product owner](#13-missing-sources-and-questions-for-the-product-owner)
14. [Cumulative maintenance](#14-cumulative-maintenance)
15. [Carried limitations](#15-carried-limitations)
16. [Revision history](#16-revision-history)

---

## 1. Where ADI Knowledge sits

Four authorities, deliberately separate. Knowledge is the newest and the least powerful.

| Authority | Answers | Never does |
|---|---|---|
| ADI Engineering Evidence | What is true about this design, product and result | Express an opinion |
| ADI Commercial Intelligence | Which eligible observation deserves emphasis here | Establish a fact |
| ADI Language (`adi-language-2026-12-21.3`) | How an eligible observation is expressed | Decide what is true or what matters |
| **ADI Knowledge (this file)** | **Why a design decision matters, and what the technology is for** | **Calculate, grade, select, claim or write** |

Knowledge informs understanding. A writer that understands why a shallow cabinet helps a refurbishment can explain a decision naturally instead of reciting a specification. It does not thereby gain the right to assert an outcome.

Three boundaries follow, and they govern every record below.

- General knowledge may be explained without a project measurement. A designer does not need this room's data to explain why source position affects modal excitation.
- General knowledge never establishes a project outcome. It cannot turn a principle into a result for these seats.
- A model-specific statement needs model-specific evidence from the existing product and engineering authorities, not a family resemblance.

---

## 2. Classification

| Class | Meaning | May support |
|---|---|---|
| **K1** | General cinema design principle | An explanation of why a decision matters, with no performance claim |
| **K2** | Manufacturer design philosophy | An explanation of design intent, attributed to the design and not to a measured outcome |
| **K3** | Product characteristic | A statement about a specific product or family, within the verified specification |
| **K4** | Conditional design application | The same, only where the recorded configuration, installation or brief matches the condition |
| **K5** | Project-specific performance | Only the existing published engineering and assessment result, at its own scope |

### Withheld states

Material that cannot be selected at all, kept here so the reasoning is not lost:

| State | Meaning |
|---|---|
| **X-excluded** | Reviewed and unsuitable for customer-facing claims |
| **X-unverified** | Plausible but not supported by the sources held |
| **X-historical** | Superseded figures or statements, retained for traceability only |
| **W-workflow** | Operating instructions about the software, never customer knowledge |

A record moves from a withheld state to a K class only on explicit approval, and only with the evidence it needs named in the record itself.

---

## 3. How to read a record

Every substantive record carries: stable reference · title · class · source (document, page or section) · the specialist principle · what ADI should understand · customer relevance · applicable products or configurations · conditions required before use · evidence required for any project-specific statement · qualifications and exclusions · related ADI Language lessons · appropriate writing surfaces · approval status · revision.

Source keys are stable and shared with the source notes in `docs/adi/knowledge-review/`: BAS, WAL, DYN, DIA, SPA, SCR, ARR, FOC, VAL, USE, GET and ART. Authority letters (B, G, D, P, I, R, V) are defined in [`ADI_KNOWLEDGE_SOURCE_REVIEW.md`](adi/ADI_KNOWLEDGE_SOURCE_REVIEW.md). Three-digit numbers are ADI Language lesson ids in `base44/shared/adiLanguage/adiLanguageLessons.js`.

Records are deliberately short. Where several sources support one principle the knowledge is consolidated once and every source is cited, rather than repeated per document.

---

## 4. Source inventory

### 4.1 Education Library — reviewed

All eleven published records in the Education Library were inventoried from the application's own records, and their content was read through the per-publication source notes below. Text and captions are complete for ten titles; GET is partial; visual passes remain outstanding for several titles, as recorded.

| Key | Publication | Cover or edition date | Pages | Extraction | Note |
|---|---|---|---:|---|---|
| BAS | Issue 1 — Designing for Better Bass | Apr 2023 | 5 | Text + visual | [BAS](adi/knowledge-review/BAS.md) |
| WAL | Issue 2 — The Cinema Baffle Wall | May 2023 | 6 | Text + visual | [WAL](adi/knowledge-review/WAL.md) |
| DYN | Issue 3 — Dynamic Range | Jun 2023 | 7 | Text | [DYN](adi/knowledge-review/DYN.md) |
| DIA | Issue 5 — Dialogue Clarity | Aug 2023 | 5 | Text + visual | [DIA](adi/knowledge-review/DIA.md) |
| SPA | Issue 6 — Spatial Resolution | Sep 2023 | 5 | Text | [SPA](adi/knowledge-review/SPA.md) |
| SCR | Behind the Screen | May 2024 | 4 | Text | [SCR](adi/knowledge-review/SCR.md) |
| ARR | David vs Goliath | Jun 2024 | 5 | Text | [ARR](adi/knowledge-review/ARR.md) |
| FOC | Stay Focussed | Oct 2024 | 5 | Text | [FOC](adi/knowledge-review/FOC.md) |
| VAL | The Free Part of RP22 | Sep 2026 | 6 | Text + visual | [VAL](adi/knowledge-review/VAL.md) |
| USE | How to Use Sound Proof | Nov 2026, Revision 2 | 18 | Text | [USE](adi/knowledge-review/USE.md) |
| GET | Getting Started with Sound Proof | Dec 2026 | 6 | Partial (pp. 4–6) | [GET](adi/knowledge-review/GET.md) |

Eleven records, 72 pages. Issue 04 is unlocated: no such record exists in the library, and no evidence establishes a publication, title or number. It is not interpolated.

### 4.2 Manufacturer reference — reviewed

| Key | Document | Pages | Review |
|---|---|---:|---|
| ART | The Art of Sound Reproduction — Audio Analysis Report, Artcoustic Loudspeakers | 5 | [ART](adi/knowledge-review/ART.md) — text, captions and the four page 4 diagrams |

### 4.3 Existing authorities consulted, not duplicated

| Authority | Use here |
|---|---|
| `docs/SOUND_PROOF_PERMANENT_REQUIREMENTS.md` | Sections 1–14 govern presentation, engineering, document integrity, commercial editorial and ADI Language |
| `docs/ADI_LANGUAGE.md` | Editorial identity, 16 subjects, 29 lessons, project-aware selection |
| `docs/adi/ADI_ENGINEERING_PRINCIPLES.md`, `engineering-knowledge-register.json` | Engineering method and lesson status |
| `base44/shared/proposalProductCatalogue.js` | The one product identity authority, including the seven-model array flag |
| Speaker Data Library (`SpeakerProduct`, `SpeakerSpecification`) | Verified product specifications; referenced, never reproduced |
| `docs/adi/PROPOSAL_EDITORIAL_PRINCIPLES.md`, `PROPOSAL_DOCUMENT_REVIEW.md`, `PROPOSAL_CLIENT_CONTEXT.md` | Proposal editorial identity |
| `docs/REPORT_07D_2R_EDITORIAL_LIBRARY.md` | Report commercial editorial library |

### 4.4 Partner Portal and outstanding sources

| Source | State |
|---|---|
| [TEC · Artcoustic Technology](adi/knowledge-review/TEC.md) | All eleven topics summarised from authenticated page text. Internal review only. Model data, illustrations and videos remain separate. |
| Manufacturer model-specific array data | Not supplied. No per-model polar, coverage or time-alignment data is held. |
| Sixth-order bandpass construction | Confirmed by the product owner on 21 December 2026 for all current Artcoustic subwoofers. See K-C01-05. |
| Education Issue 04 | Does not exist in the library. |
| GET pp. 2–3 | Not fully read; the available extract is partial. |

---

## 5. Part A — cinema design knowledge

Fourteen subjects from the Education Library. Software operating instructions are separated out as W-workflow and never appear as customer knowledge.

### A01 · The cinema experience

#### K-A01-01 · Placement, contrast and continuity
- **Class** K1 · **Source** DYN pp. 2–3 · **Lesson** 021
- **Principle** Three characteristics do different work: where sound comes from, how far it can move in level, and whether it keeps its character as it moves. A loud system can still lose the location or character of a sound.
- **ADI understanding** Treat them as separate design achievements, not one score.
- **Customer relevance** Lets a designer explain a specific decision instead of praising the system as a whole.
- **Configurations** Any multichannel system.
- **Conditions** A recorded design decision to explain.
- **Evidence** The applicable published assessments. No grade follows from the framework.
- **Qualifications** Never present the three as a ranking.
- **Surfaces** Proposal · Report intent · **Status** Proposed

#### K-A01-02 · Sound establishes place
- **Class** K1 · **Source** SPA pp. 2–3 · **Lesson** 006
- **Principle** Direction and separation let sound suggest a space beyond the frame, and keep simultaneous details distinct.
- **ADI understanding** Immersion is a consequence of layout, not of volume.
- **Customer relevance** A recognisable film moment explains why the layout was worth designing.
- **Configurations** Systems with surrounds and height channels.
- **Conditions** The layout must actually provide the separation described.
- **Evidence** Assessed layout and coverage at the seats.
- **Qualifications** No guarantee about any particular mix.
- **Surfaces** Proposal · Report intent · **Status** Proposed

#### K-A01-03 · Speech carries the scene
- **Class** K1 · **Source** DIA pp. 2, 4–5 · **Lesson** 024
- **Principle** Effortless speech is a separate objective from maximum output. Straining to follow words distracts from the film.
- **ADI understanding** Dialogue is the foundation of the experience, independent of channel count and peak capability.
- **Customer relevance** Almost every customer recognises the problem of losing a line.
- **Configurations** All, including televisions, soundbars and living rooms.
- **Conditions** A recorded dialogue or intelligibility priority strengthens it; the principle itself needs no condition.
- **Evidence** Brief, centre path and seats for any claim about this room.
- **Qualifications** Peak SPL cannot establish intelligibility, and no mix can be guaranteed.
- **Surfaces** Proposal · Report intent · **Status** Proposed

### A02 · Sound and picture working together

#### K-A02-01 · The voice inside the picture
- **Class** K4 · **Source** WAL p. 2, SCR p. 2 · **Lesson** 024
- **Principle** An acoustically transparent screen lets the centre sit within the image, which anchors dialogue to the action. A centre well below the image separates the voice from the face.
- **ADI understanding** Localisation is a geometric consequence, not a tonal one.
- **Customer relevance** Explains a construction decision the customer can picture.
- **Configurations** Front projection with an acoustically transparent screen and a behind-screen centre.
- **Conditions** Verified screen material and centre position. **Behind-screen only for the localisation statement.**
- **Evidence** Actual screen construction, speaker heights and offsets.
- **Qualifications** Never implies all three front channels are concealed, and never claims intelligibility.
- **Surfaces** Proposal · Report intent · **Status** Proposed

#### K-A02-02 · A nearby subwoofer and the picture
- **Class** K4 · **Source** SCR p. 3 · **Lesson** 013
- **Principle** Pressure from a subwoofer placed against the screen can move the screen fabric. A position convenient for cabinetry can cost picture quality or bass.
- **ADI understanding** One decision can protect another discipline.
- **Customer relevance** Shows considered design rather than equipment selection.
- **Configurations** Behind-screen subwoofers with a fabric screen.
- **Conditions** A recorded behind-screen subwoofer position.
- **Evidence** Clearance, fabric tension, airflow and the recorded installation checks.
- **Qualifications** Never claim immunity from vibration; clearance alone is not sufficient.
- **Surfaces** Proposal · Report intent · **Status** Proposed

#### K-A02-03 · Objects are not cabinets
- **Class** K4 · **Source** SPA p. 3 · **Lesson** 015
- **Principle** A renderer maps authored positions onto the feeds available. An object is not tied to one physical cabinet.
- **ADI understanding** The layout provides the positions; the format decides how they are used.
- **Customer relevance** Explains why a particular speaker position matters for movement.
- **Configurations** Object-based formats with discrete routing.
- **Conditions** Verified format, routing and geometry.
- **Evidence** Discrete channel count and the actual layout.
- **Qualifications** More cabinets on a shared feed add no independent position. Name a format only where the design establishes it.
- **Surfaces** Proposal · Report intent · **Status** Proposed

### A03 · Dialogue clarity

#### K-A03-01 · Overlapping driver ranges
- **Class** K3 · **Source** DIA p. 3, ART p. 3 · **Lesson** 028
- **Principle** Artcoustic describes overlapping usable tweeter and midrange bands, giving the designer freedom to place the crossover through the vocal range.
- **ADI understanding** Crossover choice is a design decision inside the vocal band.
- **Customer relevance** Worth one sentence where a genuine voice consideration shaped the choice.
- **Configurations** Applicable Artcoustic models only.
- **Conditions** Verified product response, directivity, phase and the actual crossover.
- **Evidence** Current product data for the specified model.
- **Qualifications** Internal driver integration, distinct from bass management. No model-specific figures are held yet.
- **Surfaces** Proposal · Report intent · **Status** Proposed, evidence outstanding

#### K-A03-02 · Sensitivity and amplifier margin
- **Class** K3 · **Source** DIA p. 3, ART p. 3 · **Lesson** 028
- **Principle** At comparable conditions, greater sensitivity produces more output for the same input, so a given level may need less drive.
- **ADI understanding** Sensitivity is about how the required level is reached, nothing more.
- **Customer relevance** Explains a specified amplifier relationship where the design makes it relevant.
- **Configurations** Where published sensitivity and amplifier power are both recorded.
- **Conditions** Equivalent impedance, bandwidth and measurement basis.
- **Evidence** Authoritative product data and the design's own output requirement.
- **Qualifications** Voltage sensitivity is not efficiency. No distortion, headroom, compression or sound-quality inference.
- **Surfaces** Proposal · Report intent · **Status** Proposed

#### K-A03-03 · Distortion in the speech band
- **Class** X-unverified · **Source** DIA p. 3 · **Lesson** 028
- **Principle as stated** The article links high sensitivity with low distortion and highlights 1.5–3.5 kHz.
- **ADI understanding** Clarity depends on behaviour at the operating level, not on a sensitivity figure.
- **Customer relevance** Not usable until evidence exists.
- **Conditions** Distortion against frequency and level, excursion, crossover and compression at comparable conditions.
- **Status** Withheld. Never promoted from sensitivity.

#### K-A03-04 · Separate the bass duty
- **Class** K4 · **Source** DIA p. 3 · **Lesson** 002
- **Principle** High-passing the satellites reduces low-frequency excursion while the subwoofers occupy positions chosen for bass. The best dialogue position need not be the best bass position.
- **ADI understanding** The two parts of the system have different jobs.
- **Customer relevance** Explains why a sub-satellite approach suits a room where the screen wall is shallow.
- **Configurations** Systems with a real crossover and separate bass sources.
- **Conditions** Actual filtering, summation, timing and subwoofer capability.
- **Evidence** Applied crossover, measured or modelled summation, P14 and P18 evidence.
- **Qualifications** Adding a subwoofer does not unload an unfiltered loudspeaker.
- **Surfaces** Proposal · Report intent · **Status** Proposed

#### K-A03-05 · A common design family
- **Class** K3 · **Source** DIA pp. 3–4 · **Lesson** 027
- **Principle** Common design intentions span soundbars and dedicated screen systems; different formats serve different space and output requirements.
- **ADI understanding** The format follows the room, not a hierarchy of quality.
- **Customer relevance** Supports a confident explanation of a soundbar or compact screen system.
- **Configurations** Soundbar and screen-system families.
- **Conditions** Current model data for the specified product.
- **Evidence** Speaker Data Library specification for that model.
- **Qualifications** Shared philosophy establishes neither identical response nor equal output.
- **Surfaces** Proposal · Report intent · **Status** Proposed

### A04 · Spatial resolution

#### K-A04-01 · Distribution at the listener
- **Class** K1 · **Source** SPA p. 4 · **Lesson** 015
- **Principle** Angular intervals and coverage decide where intermediate images can form. Evenly spaced cabinets on a wall can be unevenly spaced from a seat.
- **ADI understanding** Judge the layout from the seats, not from the drawing.
- **Customer relevance** Explains why a position was chosen, in terms the customer hears.
- **Configurations** Any surround layout.
- **Conditions** Seat angles and heights recorded.
- **Evidence** Assessed seat geometry and coverage.
- **Qualifications** Stereo imaging is an analogy only.
- **Surfaces** Proposal · Report intent · **Status** Proposed

#### K-A04-02 · Seats against a wall
- **Class** K4 · **Source** SPA p. 4 · **Lesson** 018
- **Principle** Very close rear loudspeakers can dominate and provide little useful separation; a smaller layout may work better within fixed seating constraints.
- **ADI understanding** Omitting equipment can be positive advice.
- **Customer relevance** A defensible reason for a considered, smaller system.
- **Configurations** Rooms where the rear row sits close to the wall.
- **Conditions** Actual wall and baffle distances.
- **Evidence** Seat positions and applicable spacing results.
- **Qualifications** 5.1.2, 7.1.4 and 9.1.6 in the source are examples, not recommendations.
- **Surfaces** Proposal · Report intent · **Status** Proposed

#### K-A04-03 · Front wides as a bridge
- **Class** K4 · **Source** SPA p. 5 · **Lesson** 015
- **Principle** Wides can bridge the interval between the screen and the side surrounds, giving an object leaving the picture an intermediate direction.
- **ADI understanding** Value depends on the size of the actual gap.
- **Customer relevance** A concrete benefit for a specific pair of loudspeakers.
- **Configurations** Systems with front wides and the processing to drive them.
- **Conditions** Recorded gap, routing and amplifier channels.
- **Evidence** Seat angles and the assessed layout.
- **Qualifications** Never claim improved movement from the presence of the pair alone.
- **Surfaces** Proposal · Report intent · **Status** Proposed

#### K-A04-04 · Electronics after layout
- **Class** K4 · **Source** SPA p. 5 · **Lesson** 009
- **Principle** Rendered channels, available outputs and powered channels can differ; a processor may need external amplification.
- **ADI understanding** The layout is chosen for the room, then supported by the electronics.
- **Customer relevance** Explains why an amplifier is part of the design rather than an add-on.
- **Conditions** Exact processor, format, pre-outs and installed power.
- **Evidence** Recorded equipment and channel allocation.
- **Surfaces** Proposal · Report intent · **Status** Proposed

### A05 · Dynamic range

#### K-A05-01 · Both ends of the range
- **Class** K1 · **Source** DYN pp. 3–4 · **Lesson** 003
- **Principle** Background noise limits quiet detail and clean output bounds peaks; film impact depends on the contrast between them.
- **ADI understanding** Contrast is the experience; level is only its upper bound.
- **Customer relevance** A quiet exchange and a sudden event explain the design better than a figure.
- **Conditions** A recorded noise assumption or output objective.
- **Evidence** Assessed peaks and the brief.
- **Qualifications** Never imply measured silence or habitual reference playback.
- **Surfaces** Proposal · Report intent · **Status** Proposed

#### K-A05-02 · Peak, basis and scope
- **Class** K5 · **Source** DYN p. 4, FOC p. 3 · **Lesson** 005
- **Principle** Screen capability is scoped to the reference seat, an assigned band and post-EQ conditions. A peak is easily mistaken for sustained listening level.
- **ADI understanding** Read the result with its basis, never as a general capability.
- **Evidence** Published P12 or P13 at its own basis, for this design and version.
- **Qualifications** Historical minimum and recommended figures in the source are examples to verify, never substitutes for a selected target.
- **Surfaces** Report intent · Proposal · **Status** Proposed

#### K-A05-03 · Distance and level
- **Class** K1 · **Source** DYN p. 4, ARR p. 4 · **Lesson** 027
- **Principle** In free field, doubling distance from a point source reduces pressure by about 6 dB. A longer throw changes the requirement.
- **ADI understanding** Listening distance is a design input, not a detail.
- **Customer relevance** Explains why a larger room or a further row changes the specification.
- **Evidence** Recorded seat distances and the assessed result.
- **Qualifications** The roughly 4 dB per doubling figure for an array in the source is conditional and requires measured propagation data.
- **Surfaces** Proposal · Report intent · **Status** Proposed

### A06 · Timbre matching

#### K-A06-01 · Tonal continuity
- **Class** K1 · **Source** DYN p. 3 · **Lesson** 004
- **Principle** A moving sound should keep its character between loudspeakers and seats; an abrupt change draws attention to a cabinet.
- **ADI understanding** Consistency is heard as continuity, not as a measurement.
- **Customer relevance** Explains why identical screen channels matter.
- **Configurations** Systems with matched front channels.
- **Conditions** Verified model identity and installation.
- **Evidence** Off-axis data and the assessed coverage result.
- **Qualifications** Identical models help but do not ensure identical in-room response, and never imply every seat hears the same.
- **Surfaces** Proposal · Report intent · **Status** Proposed

#### K-A06-02 · Coverage is not measured tone
- **Class** K1 · **Source** USE pp. 3, 7 · **Lesson** 023
- **Principle** Measured polar windows, declared dispersion and estimates carry different confidence; a coverage result cannot reconstruct in-room tone.
- **ADI understanding** Know which evidence a statement rests on.
- **Evidence** The current P17 method and its data basis.
- **Qualifications** Never present coverage equivalence as tonal equivalence.
- **Surfaces** Report intent · **Status** Proposed

### A07 · Bass reproduction

#### K-A07-01 · Placement before product
- **Class** K1 · **Source** BAS p. 2 · **Lesson** 002
- **Principle** Model feasible positions against the actual seats first; the room favours different positions at different frequencies.
- **ADI understanding** Position is the largest free variable in bass design.
- **Customer relevance** Explains why space was reserved before the system was sized.
- **Evidence** Room, seats, available positions and like-for-like predictions.
- **Qualifications** Cabinet fit and output are checked separately.
- **Surfaces** Proposal · Report intent · **Status** Proposed

#### K-A07-02 · Deep cancellations
- **Class** K1 · **Source** BAS p. 2 · **Lesson** 023
- **Principle** Changing source position can reduce destructive interference; boost spends headroom with little recovery at a null.
- **ADI understanding** Move the source before adding power.
- **Evidence** Seat traces, bandwidth, summation and headroom.
- **Qualifications** The source's 10 dB dip at 35 Hz is illustrative only.
- **Surfaces** Proposal · Report intent · **Status** Proposed

#### K-A07-03 · How loud and how deep
- **Class** K5 · **Source** USE pp. 10, 12 · **Lesson** 005
- **Principle** P14 integrates output at the reference position; P18 describes extension on the selected basis. One trace height establishes neither.
- **ADI understanding** Impact and reach are different objectives.
- **Evidence** Published P14 and achieved P18 with matching target bases; missing status kept distinct from a valid zero.
- **Surfaces** Report intent · Proposal · **Status** Proposed

#### K-A07-04 · Reading the graph layers
- **Class** K5 · **Source** USE p. 12 · **Lesson** 005
- **Principle** Uncorrected shape, room contribution, product ceiling, combined ceiling, target and corrected prediction are different quantities, and a target can lie beyond capability.
- **ADI understanding** Say what each comparison establishes before drawing a conclusion.
- **Evidence** Same band, scale, smoothing, seat and target.
- **Qualifications** A prediction is not an installed measurement.
- **Surfaces** Report intent · **Status** Proposed

#### K-A07-05 · Reserve already spent is not spare output
- **Class** K4 · **Source** REPORT-08E · **Lesson** 030
- **Principle** Subwoofer capability is specified with allowance for the equalisation this room needs and the safety margin the assessment applies, so the system meets its selected output target at the reference position rather than only on paper. That allowance is already spent in the published capability, so the difference to the target is not spare headroom.
- **ADI understanding** An allowance that has already been spent is never described as something still available. The target is stated as met or not met, and the published capability stands on its own where the technical page states it.
- **Customer relevance** Explains why the specified subwoofers are the right ones for this room, instead of inviting the customer to read a residual figure as output they still have in reserve.
- **Evidence** The published selected target, the published post-EQ capability and the target attainment, with their assessment conditions.
- **Selection** Offered only where the Parameter 14 assessment published both the selected target and the post-equalisation capability (`published_output_assessment`). A design that owns a subwoofer but published no such pair does not receive it, and the record carries no other signal.
- **Qualifications** It never derives an output claim from the gap, never attaches a figure to it, and never suggests the output capability is available at the extension frequency: extension and output are separate assessments of the same system. A genuine shortfall against the target is still stated plainly.
- **Surfaces** Report intent · Proposal · **Status** Approved, permanent

### A08 · Multiple subwoofers and bass consistency

#### K-A08-01 · Consistency versus capacity
- **Class** K1 · **Source** BAS p. 3 · **Lesson** 002
- **Principle** Distributed sources excite room modes differently, so seats may agree more closely even where a smaller system already meets peak output.
- **ADI understanding** Additional sources can buy agreement rather than level.
- **Customer relevance** Explains why another location earns its place when output is already sufficient.
- **Evidence** Matched per-seat predictions and an independent output check.
- **Qualifications** The source's one-versus-four comparison gives no universal count or guaranteed gain.
- **Surfaces** Proposal · Report intent · **Status** Proposed

#### K-A08-02 · Quality and consistency
- **Class** K5 · **Source** USE pp. 12–14 · **Lesson** 002
- **Principle** P19 reference variation and P20 between-seat deviation can move differently; a good central result can conceal poor agreement elsewhere.
- **ADI understanding** Two numbers, two meanings, one seating area.
- **Evidence** Like-for-like published results at their own scope.
- **Qualifications** Similar seat responses may share the same peak or null.
- **Surfaces** Report intent · Proposal · **Status** Proposed

#### K-A08-03 · What extra cabinets buy
- **Class** K1 · **Source** USE pp. 13–14, BAS p. 3 · **Lesson** 009
- **Principle** The guide changes count and position together, so its result compares arrangements without isolating quantity.
- **ADI understanding** Quantity is never the argument on its own.
- **Customer relevance** A truthful explanation of what the additional units change.
- **Evidence** A project-specific comparison, prices and priorities.
- **Qualifications** Never present an extra pair as the only route; check a feasible alternative first.
- **Surfaces** Proposal · Report intent · **Status** Proposed

#### K-A08-04 · Independent outputs and routing
- **Class** K4 · **Source** BAS p. 4 · **Lesson** 009
- **Principle** Two sockets can share processing; relative arrival times affect summation, especially front to back.
- **ADI understanding** Configuration determines whether positions can be used independently.
- **Evidence** Actual processor routing, timing and response.
- **Qualifications** Symmetry may suit a shared feed but does not prove it.
- **Surfaces** Proposal · Report intent · **Status** Proposed

### A09 · Loudspeaker positioning and aiming

#### K-A09-01 · Aim and pattern together
- **Class** K1 · **Source** WAL p. 5 · **Lesson** 013
- **Principle** Axis and dispersion jointly determine coverage; a wider nominal angle need not give a better result at the seats.
- **ADI understanding** Aiming is part of the design, not a commissioning afterthought.
- **Evidence** Seat angles and frequency-dependent polar data.
- **Qualifications** The source's 80° and 60° examples are specific, not a ranking.
- **Surfaces** Proposal · Report intent · **Status** Proposed

#### K-A09-02 · Set the mechanical aim
- **Class** K4 · **Source** WAL p. 6 · **Lesson** 013
- **Principle** An adjustable bracket can establish both axes before calibration, and an accessible fixing makes the intended aim repeatable.
- **ADI understanding** Adjustability has value only if it is used deliberately.
- **Evidence** Mount compatibility, travel and the acoustic axis.
- **Qualifications** A laser indicates a line, not an acoustic axis.
- **Surfaces** Proposal · Report intent · **Status** Proposed

#### K-A09-03 · Find the limiting listener
- **Class** K1 · **Source** USE pp. 7–8, FOC pp. 2–3 · **Lesson** 018
- **Principle** Distant and sharply off-axis listeners face different limits, and the nearest seat can be the harder coverage case.
- **ADI understanding** Diagnose the cause before changing the model.
- **Evidence** Per-seat evidence at its declared scope.
- **Qualifications** Additional power may do little for a coverage problem.
- **Surfaces** Proposal · Report intent · **Status** Proposed

#### K-A09-04 · Overhead count and aim
- **Class** K4 · **Source** USE p. 7 · **Lesson** 015
- **Principle** Plan symmetry can hide a vertical coverage gap; height, orientation and row spacing decide whether a middle pair is useful or redundant.
- **ADI understanding** Count is not coverage.
- **Evidence** Ceiling, axes, gaps, feeds and the stated intent.
- **Qualifications** The specific four-versus-six comparison is a synthesis, not a rule.
- **Surfaces** Proposal · Report intent · **Status** Proposed

### A10 · Seating and room interaction

#### K-A10-01 · Clearance from a boundary
- **Class** K5 · **Source** VAL p. 3 · **Lesson** 013
- **Principle** Each listener's head is assessed against the relevant boundary or protruding baffle; extra space can reduce dominance and open placement options.
- **ADI understanding** Seating decisions constrain everything downstream.
- **Evidence** Assessed clearance for the actual seats and the applicable definition.
- **Qualifications** The printed thresholds must be verified against current authority; distance alone does not prove consistency.
- **Surfaces** Proposal · Report intent · **Status** Proposed

#### K-A10-02 · Zones and intervals
- **Class** K4 · **Source** VAL p. 4 · **Lesson** 015
- **Principle** Permitted locations and the gaps between neighbours answer different questions; a long room can have valid positions yet leave large intervals.
- **Evidence** The assessed parameters for the relevant audience.
- **Qualifications** Added channels may cost more; never imply a benefit from a count.
- **Surfaces** Proposal · Report intent · **Status** Proposed

#### K-A10-03 · Audience before layout
- **Class** K1 · **Source** USE pp. 6–7 · **Lesson** 013
- **Principle** Screen size, listening distance and speaker positions interact; moving a row changes scale, coverage, output and modal relationships together.
- **ADI understanding** Change one variable, then check the coupled consequences.
- **Evidence** Room, elements, screen, actual seats and reference position.
- **Qualifications** No priority follows from a seat label.
- **Surfaces** Proposal · Report intent · **Status** Proposed

#### K-A10-04 · Assess feasibility twice
- **Class** K4 · **Source** USE p. 11 · **Lesson** 009
- **Principle** A relative layout precedes a product-dependent assessment; the acoustically attractive option may obstruct a door or exceed cabinet limits.
- **Evidence** Actual locations, model, power and completed results.
- **Qualifications** A suggested layout is not an applied decision.
- **Surfaces** Proposal · Report intent · **Status** Proposed

### A11 · Screen width and cinematic immersion

#### K-A11-01 · The viewing angle is an input
- **Class** K1 · **Source** ADI-LANG-001 conditions, D06 · **Lesson** 001
- **Principle** Viewing angle substantiates the design in the technical assessment; the client explanation normally communicates the scale and involvement of the picture.
- **ADI understanding** The measurement is evidence for a benefit, not the benefit.
- **Customer relevance** Picture scale is one of the most immediately understood qualities of a cinema.
- **Evidence** Recorded screen width and seat distances.
- **Qualifications** Never state a width or diagonal the evidence does not carry.
- **Surfaces** Proposal · Report intent · **Status** Approved principle (D06)

#### K-A11-02 · Width, never diagonal
- **Class** K1 · **Source** ADI-LANG-017 · **Lesson** 017
- **Principle** A projection screen size is always the image width.
- **ADI understanding** A permanent terminology rule, not a preference.
- **Qualifications** None. **Surfaces** All · **Status** Approved

### A12 · Screen walls, baffles and installation

#### K-A12-01 · An accessible front wall
- **Class** K4 · **Source** WAL p. 2 · **Lesson** 013
- **Principle** A separate frame can leave shallow brackets adjustable within a treated wall; aiming and service access matter after the finishes go in.
- **Customer relevance** Explains why depth was reserved behind the screen.
- **Evidence** Section drawing, bracket travel, treatment and access.
- **Qualifications** Include subwoofers only where supported.
- **Surfaces** Proposal · Report intent · **Status** Proposed

#### K-A12-02 · Boundary interference
- **Class** K1 · **Source** WAL p. 3 · **Lesson** 023
- **Principle** Direct and reflected sound interact according to offset and treatment, and the response can change well above the bass range.
- **ADI understanding** The wall is part of the loudspeaker's acoustic environment.
- **Evidence** Boundary geometry, treatment data and measured response.
- **Qualifications** The source's 250 mm comparison is illustrative; there is no transferable correction curve, and the manufacturer's 2–3 dB figure is not adopted as one.
- **Surfaces** Proposal · Report intent · **Status** Proposed

#### K-A12-03 · A controlled enclosure
- **Class** K4 · **Source** WAL p. 4 · **Lesson** 027
- **Principle** Volume, damping and rigidity contribute to the designed response, and shared cavities can introduce unwanted coupling.
- **Evidence** Manufacturer enclosure requirements and cavity details.
- **Qualifications** Avoid blanket judgements about in-wall products.
- **Surfaces** Proposal · Report intent · **Status** Proposed

#### K-A12-04 · Screen loss and setback
- **Class** K4 · **Source** SCR p. 2 · **Lesson** 023
- **Principle** Reflections can colour the response and transmission compensation consumes reserve; reducing depth can change the acoustic result.
- **Evidence** Screen material data, spacing and post-EQ headroom.
- **Qualifications** The source's 150 mm recommendation and the 300 mm exceptional case must be verified before use; a closer waveguide needs combination-specific data.
- **Surfaces** Report intent · **Status** Proposed, verification required

#### K-A12-05 · Downward venting
- **Class** K3 · **Source** SCR p. 4 · **Lesson** 027
- **Principle** An illustrated bandpass design routes output through a second chamber and downwards, which can help where depth is tight.
- **Evidence** Verified model construction, fit and screen stability under load.
- **Qualifications** No exemption from placement guidance; the vent must stay clear.
- **Surfaces** Proposal · **Status** Proposed

### A13 · The free part of RP22

#### K-A13-01 · Sequence the investment
- **Class** K1 · **Source** VAL pp. 2, 6 · **Lesson** 009
- **Principle** Resolve geometry early; seating and cable positions are cheaper to change on paper than after construction.
- **Customer relevance** Positions the design conversation around decisions rather than expenditure.
- **Evidence** Actual flexibility, project stage and cost scope.
- **Qualifications** Never promise a saving without a cost basis.
- **Surfaces** Proposal · Report intent · **Status** Proposed

#### K-A13-02 · Height reproduction method
- **Class** K5 · **Source** VAL p. 4 · **Lesson** 023
- **Principle** Reflected and direct height reproduction have different eligibility, so the intended method constrains the ambition before equipment is chosen.
- **Evidence** The applicable assessed parameter for the actual ceiling and layout.
- **Qualifications** The edition reviewed allows upfiring at the lower levels only; verify against current authority before stating anything.
- **Surfaces** Report intent · **Status** Proposed, verification required

#### K-A13-03 · Use the processing already present
- **Class** K4 · **Source** VAL p. 5 · **Lesson** 009
- **Principle** An installed renderer may have useful spare capacity that addresses an identified gap.
- **Evidence** Format, discrete feeds, amplification and cost.
- **Surfaces** Proposal · Report intent · **Status** Proposed

#### K-A13-04 · Like-for-like evidence
- **Class** K5 · **Source** USE p. 9 · **Lesson** 005
- **Principle** A completed index summarises trade-offs; a change can matter within one level, and a higher score need not match the client's preferred balance.
- **Evidence** Completed results on the same scope and targets, with the underlying change explained.
- **Qualifications** No percentage, whole-room grade or provisional score.
- **Surfaces** Report intent · **Status** Proposed

#### K-A13-05 · Read the limiting result
- **Class** K5 · **Source** USE p. 8 · **Lesson** 005
- **Principle** A group view highlights a limiting assessment, while an average can obscure a particular restriction.
- **Evidence** The parameter and audience involved, with unknown, inapplicable and assumed kept distinct.
- **Surfaces** Report intent · **Status** Proposed

#### K-A13-06 · Compare evidence quality, not manufacturers
- **Class** K1 · **Source** USE p. 18 · **Lesson** 023
- **Principle** Input completeness affects confidence in an output estimate; data availability cannot rank a manufacturer.
- **Qualifications** Hold distance, power and target basis fixed; explain only the supported difference.
- **Surfaces** Report intent · **Status** Proposed

### A14 · Calibration and commissioning

#### K-A14-01 · Carry intent forward
- **Class** K4 · **Source** USE p. 17 · **Lesson** 013
- **Principle** Design intent helps installation and commissioning teams understand priorities, where a handover would otherwise lose the reason for a choice.
- **Evidence** Confirmed scope only.
- **Qualifications** Avoid generic promises about later verification in proposal prose.
- **Surfaces** Report intent · **Status** Proposed

#### K-A14-02 · Demonstrate rather than assert
- **Class** K4 · **Source** FOC p. 5 · **Lesson** 006
- **Principle** Rooms with different objectives make trade-offs audible, and a listener can judge which qualities matter to them.
- **Evidence** Confirmed rooms and setups.
- **Qualifications** Different rooms confound attribution to one loudspeaker or rating.
- **Surfaces** Proposal · **Status** Proposed

#### K-A14-03 · Images and scope
- **Class** K4 · **Source** USE pp. 16–17 · **Lesson** 011
- **Principle** A render can suggest finishes or equipment outside the offer; a convincing presentation can imply scope.
- **Evidence** Image provenance, inclusion list and the actual drawing.
- **Surfaces** Proposal · **Status** Proposed

#### K-A14-04 · One agreed design
- **Class** W-workflow · **Source** USE pp. 15–17, GET pp. 4–6 · **Lesson** 019
- **Principle** Technical documents and narrative need a common decision record, and old files can describe a superseded option.
- **Status** Workflow only. Never customer knowledge, never proposal prose.

### Additional subject proposed

**A15 · Handover, commissioning and aftercare** is proposed as a future subject. The available sources describe handover intent and demonstration, but not a commissioning method, measurement protocol or aftercare position. No records are created until source material exists.

---

## 6. Part B — Artcoustic technology

Manufacturer knowledge, from ART and the existing product authority. Every record is subordinate to the published engineering evidence and the verified product specification.

### B01 · Artcoustic modular design philosophy

#### K-B01-01 · One design intention across formats
- **Class** K2 · **Source** ART pp. 1–5, DIA pp. 3–4 · **Lesson** 027
- **Principle** The manufacturer describes a consistent design intention across arrays, on-wall cabinets, soundbars and subwoofers: controlled directivity, shallow domestic cabinets and a scalable range.
- **ADI understanding** The range is a system of related design decisions, not a ladder of models.
- **Customer relevance** Explains why a particular format suits a particular room.
- **Conditions** Verified product identity and the recorded installation.
- **Evidence** Speaker Data Library specification for the specified model.
- **Qualifications** Shared philosophy establishes neither identical response nor equal output. Model-specific statements need model data.
- **Surfaces** Proposal · Report intent · **Status** Proposed

### B02 · Scalability and product selection

#### K-B02-01 · Scale the specification to the cinema
- **Class** K1 · **Source** ADI-LANG-027, ARR pp. 2–3, FOC pp. 3–4 · **Lesson** 027
- **Principle** The range allows the loudspeaker to be chosen for the screen width, listening distance, installation space, required output and performance objective of this room.
- **ADI understanding** Intelligent specification is a professional judgement, not a size ranking.
- **Customer relevance** Answers the customer's real question about why this model, not a bigger one.
- **Conditions** Recorded models, quantities, positions, screen width and distances.
- **Evidence** Product assessment and the published result at its own scope.
- **Qualifications** Never claim universal suitability, unlimited distance or a guaranteed target.
- **Surfaces** Proposal · Report intent · **Status** Approved principle (D03, lesson 027)

#### K-B02-02 · A smaller model can be the right answer
- **Class** K1 · **Source** FOC pp. 3–4, ADI-LANG-029 · **Lesson** 029
- **Principle** Shorter surround distances can let a smaller model meet the duty; a consistent tonal aim does not require the largest cabinet everywhere.
- **Qualifications** Verify coverage, output and tonal compatibility independently.
- **Surfaces** Proposal · Report intent · **Status** Approved principle (D01, D02)

### B03 · Domestic integration and professional performance

#### K-B03-01 · A shallow cabinet in a domestic wall
- **Class** K2 · **Source** ART pp. 1, 5 · **Lesson** 027
- **Principle** The manufacturer designs shallow cabinets so a cinema can be built into a domestic room without the depth a large freestanding system requires.
- **Conditions** Recorded wall depth and construction.
- **Evidence** Current model dimensions.
- **Qualifications** Never a claim about a specific room without the recorded construction.
- **Surfaces** Proposal · Report intent · **Status** Proposed

### B04 · Array technology

#### K-B04-01 · Closely spaced drive units
- **Class** K2 · **Source** ART p. 1 · **Lesson** 027
- **Principle** Several closely spaced, in-phase drive units can behave as a near-line source rather than as separate cabinets.
- **ADI understanding** The arrangement is the design intent; the result is a property of the specific model.
- **Evidence** Catalogue-resolved model identity from the shared array flag.
- **Qualifications** Never infer identical directivity, time alignment, coverage or output across the seven confirmed models.
- **Surfaces** Proposal · Report intent · **Status** Proposed

#### K-B04-02 · Orientation sets the pattern
- **Class** K4 · **Source** ART p. 1 · **Lesson** 013
- **Principle** A line source radiates differently along and across its length; orientation therefore changes coverage.
- **Conditions** Verified installed orientation.
- **Evidence** Actual mounting and model-specific polar data.
- **Surfaces** Proposal · Report intent · **Status** Proposed

#### K-B04-03 · Directing energy at the seats
- **Class** K4 · **Source** ART p. 1, ARR p. 2 · **Lesson** 013
- **Principle** Directivity can concentrate energy on the seating and reduce what is sent to surfaces that serve no listener.
- **Conditions** Recorded seat angles and chosen aim.
- **Qualifications** A claimed reduction in room interaction requires evidence, not the pattern alone. The source's light-beam analogy is a teaching aid, not an acoustic model.
- **Surfaces** Proposal · Report intent · **Status** Proposed

#### K-B04-04 · The confirmed array models
- **Class** K3 · **Source** `base44/shared/proposalProductCatalogue.js` · **Lesson** 029
- **Principle** Exactly seven current models carry the manufacturer-confirmed classification: EVOLVE 4-2, EVOLVE 6-3, EVOLVE 8-4, Spitfire Q 4-3, Spitfire Q 6-3, Spitfire Q 4-5 and Spitfire Q 8-5. No other current model is an array. K-C01-03a separately approves directional driver array wording for two overheads.
- **ADI understanding** The fact is recorded once, in the product catalogue, and read from there.
- **Qualifications** This reference does not create a second classification. A mixed system attributes array technology only to the applicable models. In the catalogue, Spitfire products are labelled `Q4-3` and so on; the manufacturer's own styling is `Spitfire Q 4-3`.
- **Status** Approved and implemented

#### K-B04-05 · Array classification is not a performance claim
- **Class** X-excluded · **Source** ART p. 1 · **Lesson** 029
- **Principle as stated** Arrays are universally superior, and coverage is identical everywhere in a room.
- **Status** Excluded. Classification establishes no superiority, and no source holds seat-by-seat evidence for identical coverage.

### B05 · Sensitivity and amplifier requirements

#### K-B05-01 · How the required level is reached
- **Class** K3 · **Source** ART p. 3, DIA p. 3 · **Lesson** 028
- **Principle** At comparable conditions a more sensitive loudspeaker produces more output for the same input, so a given level may need less drive and leave amplifier margin.
- **Evidence** Equivalent impedance, bandwidth and measurement basis; the design's own output requirement.
- **Qualifications** Sensitivity establishes no extra headroom, lower distortion, reduced compression, lower consumption or superior sound.
- **Surfaces** Proposal · Report intent · **Status** Approved principle (lesson 028)

#### K-B05-02 · Reference level in any room
- **Class** X-excluded · **Source** ART p. 3 · **Lesson** 028
- **Principle as stated** A high-sensitivity design guarantees reference-level performance in any room.
- **Status** Excluded. Capability is scoped to the reference seat, band, post-EQ basis and this design's published result.

### B06 · Dispersion and directivity

#### K-B06-01 · Nominal angle and actual coverage
- **Class** K1 · **Source** WAL p. 5, FOC pp. 2–3 · **Lesson** 018
- **Principle** A published nominal angle is not a coverage result; what reaches a seat depends on axis, distance and frequency.
- **Evidence** Seat angles and frequency-dependent polar data.
- **Surfaces** Proposal · Report intent · **Status** Proposed

#### K-B06-02 · Vertical control has two edges
- **Class** K4 · **Source** ARR p. 4 · **Lesson** 013
- **Principle** Narrower vertical radiation may reduce floor and ceiling excitation, and the same pattern can miss a raised row.
- **Conditions** Verified rake and ear heights.
- **Qualifications** No implied room treatment.
- **Surfaces** Proposal · Report intent · **Status** Proposed

### B07 · Sub-sat design

#### K-B07-01 · Different jobs for the two halves
- **Class** K4 · **Source** DIA p. 3, ART p. 3 · **Lesson** 002
- **Principle** Separating bass duties lets the satellites work within a narrower band and lets the bass sources occupy positions chosen for bass.
- **Evidence** Applied crossover, summation, timing and subwoofer capability.
- **Qualifications** Adding a subwoofer does not unload an unfiltered loudspeaker.
- **Surfaces** Proposal · Report intent · **Status** Proposed

#### K-B07-02 · The best dialogue position is not the best bass position
- **Class** K1 · **Source** DIA p. 3 · **Lesson** 002
- **Principle** The centre belongs with the picture; the bass sources belong where the room's modes are best managed.
- **Surfaces** Proposal · Report intent · **Status** Proposed

### B08 · Bandpass subwoofer technology

#### K-B08-01 · Enclosure and acoustic filtering
- **Class** K2 · **Source** ART p. 2 · **Lesson** 002
- **Principle** The manufacturer describes a bandpass arrangement in which the driver works inside an enclosure and its output passes through a tuned acoustic filter, so the useful band is shaped by the enclosure as well as the driver.
- **ADI understanding** Enclosure design is a way of shaping the working band.
- **Evidence** K-C01-05 confirms sixth-order bandpass construction across the current range. Check model data separately for port geometry and installation clearances.
- **Qualifications** Enclosure type establishes no extension, output, distortion, durability or consistency advantage.
- **Surfaces** Proposal · Report intent · **Status** Proposed

#### K-B08-02 · Compactness buys placement
- **Class** K4 · **Source** ART p. 2, SCR p. 4 · **Lesson** 002
- **Principle** Useful output from a small enclosure can make more positions physically usable, and position is what the bass result depends on.
- **Evidence** Current dimensions, applied positions and the project's own P14, P18, P19 and P20 evidence.
- **Surfaces** Proposal · Report intent · **Status** Proposed

#### K-B08-03 · Enclosure claims withheld
- **Class** X-excluded · **Source** ART p. 2 · **Lesson** 002
- **Principle as stated** Bandpass construction guarantees deeper extension, greater output, lower distortion, greater durability and better seat-to-seat consistency.
- **Status** Excluded. Each is a performance or comparative claim needing evidence that does not exist here.

### B09 · Dialogue and crossover design

#### K-B09-01 · Dialogue is the foundation
- **Class** K1 · **Source** ART p. 3, DIA p. 2 · **Lesson** 024
- **Principle** Following dialogue is fundamental to the cinema experience, independently of channel count and maximum output capability.
- **ADI understanding** A screen-independent principle, available to every design.
- **Customer relevance** The most universally recognised quality of a good cinema.
- **Conditions** None for the principle.
- **Qualifications** No performance claim follows, and no intelligibility guarantee.
- **Surfaces** Proposal · Report intent · **Status** Proposed. This record answers the screen-type gap recorded under ADI-LANG-024.

#### K-B09-02 · Crossover through the vocal range
- **Class** K3 · **Source** ART p. 3, DIA p. 3 · **Lesson** 028
- **Principle** Overlapping usable driver bands give the designer freedom to place the crossover through the speech range.
- **Evidence** Verified response, directivity, phase and the actual crossover.
- **Qualifications** No model-specific figures are held; do not state a crossover point.
- **Surfaces** Proposal · Report intent · **Status** Proposed, evidence outstanding

#### K-B09-03 · Work handed to the bass system
- **Class** K4 · **Source** DIA p. 3, ART p. 3 · **Lesson** 002
- **Principle** Filtering the main loudspeakers reduces the low-frequency workload they carry.
- **Evidence** Actual filtering and summation.
- **Surfaces** Proposal · Report intent · **Status** Proposed

### B10 · Common tonal design philosophy

#### K-B10-01 · Shared intention, individual results
- **Class** K2 · **Source** DIA pp. 3–4, FOC pp. 3–4 · **Lesson** 027
- **Principle** The manufacturer describes common tonal intentions across its families, so a system can be assembled from different formats.
- **Qualifications** Shared intention establishes neither identical response nor equal output; verify each model and the assessed coverage.
- **Surfaces** Proposal · Report intent · **Status** Proposed

### B11 · Dolby Atmos applications

[TEC 10](adi/knowledge-review/TEC.md) describes object placement and height in Atmos mixes. For a verified overhead layout, explain how a film can use the space above the seating. Confirm the actual format separately. The portal mentions Spitfire Q in DARDT. Confirm current model listings before using that detail. No certification or endorsement follows.

### B12 · Danish design and architectural integration

[TEC introduction](adi/knowledge-review/TEC.md) traces the slim cabinet design to Danish design traditions. Where shallow depth matters, explain what space the specified cabinet leaves for this installation. Check actual dimensions and mounting clearances. Design heritage establishes no manufacturing location.

### B13 · Manufacture and craftsmanship

[TEC 11](adi/knowledge-review/TEC.md) describes hand manufacture at a European factory. Keep this as manufacturer background until product scope and current customer wording are confirmed. Do not infer a particular country, component origin or acoustic result.

### B14 · On-wall loudspeaker design and installation flexibility

#### K-B14-01 · Slim cabinet, independent positioning
- **Class** K2 · **Source** ART p. 5 · **Lesson** 013
- **Principle** A slim on-wall cabinet can be positioned and aimed without being built into the wall structure.
- **Conditions** Verified model and recorded installation.
- **Evidence** Manufacturer installation guidance and recorded mount, height and orientation.
- **Qualifications** On-wall capability does not establish that this installation is on-wall, angled or concealed.
- **Surfaces** Proposal · Report intent · **Status** Proposed

#### K-B14-02 · Aiming after the finishes
- **Class** K4 · **Source** ART p. 5, WAL p. 6 · **Lesson** 013
- **Principle** Independent mounting allows height and angle to be adjusted during installation, which matters where the wall build is fixed or the room is being refurbished.
- **Evidence** Recorded adjustment, travel and the intended aim.
- **Surfaces** Proposal · Report intent · **Status** Proposed

#### K-B14-03 · Less construction, not less performance
- **Class** K4 · **Source** ART pp. 4–5 · **Lesson** 027
- **Principle** A surface-mounted solution can reduce the construction a room requires while keeping the intended acoustic aim.
- **Conditions** Recorded brief, construction and constraints.
- **Qualifications** Never a guaranteed saving in cost or time. Explain the selected approach on its own merits without disparaging in-wall or flush construction.
- **Surfaces** Proposal · Report intent · **Status** Proposed

#### K-B14-04 · Flush and surface mounting
- **Class** K4 · **Source** ART p. 4, WAL p. 3 · **Lesson** 023
- **Principle** The audible consequence of a mounting choice depends on the loudspeaker, its response, the baffle and the treatment; the two approaches solve different problems.
- **Evidence** Verified construction, position and treatment.
- **Qualifications** The manufacturer's 2–3 dB figure is not a general correction, and the page 4 diagrams establish no transferable value. A claim that flush-mounted loudspeakers cannot be angled is conditional on the actual mounting.
- **Surfaces** Proposal · Report intent · **Status** Proposed

#### K-B14-05 · Cost and treatment claims withheld
- **Class** X-excluded · **Source** ART pp. 4–5 · **Lesson** 023
- **Principle as stated** On-wall installation guarantees lower construction cost, and acoustic treatment removes boundary interaction entirely.
- **Status** Excluded. Both require project-specific evidence, and neither is established by the source.

---

## 7. Part C — individual product knowledge

The catalogue at `base44/shared/proposalProductCatalogue.js` is the product identity authority: 29 products across six families plus treatment. Specifications live in the Speaker Data Library and are referenced, never reproduced here. This section records what ADI knows, and precisely what it does not.

| Family | Catalogue products | Kind | Array models |
|---|---|---|---|
| Spitfire | `q4-3`, `q6-3`, `q4-5`, `q8-5`, `spitfire-cloud`, `spitfire-a6`, `spitfire-a4`, `diablo` | LCR and overhead | Q4-3, Q6-3, Q4-5, Q8-5 |
| Evolve | `evolve-1`, `evolve-1-1`, `sl-evolve-1-1`, `evolve-2-1`, `evolve-3-1`, `evolve-4-2`, `evolve-6-3`, `evolve-8-4` | Surround | Evolve 4-2, 6-3, 8-4 |
| Architect | `architect-mikro`, `architect-2-1`, `architect-4-2`, `architect-4-2-mk2`, `architect-pas2-2` | Overhead | None |
| Soundbar | `c-1`, `c4-1`, `multi-lcr`, `multi-mono`, `hspl-lcr`, `hspl-mono` | Soundbar | None |
| Subwoofer | `sub2-12`, `sub3-12`, `sub4-12` | Subwoofer | Not applicable |
| Mikro | `mikro` | Overhead | None |
| Treatment | `abfuser` | Acoustic treatment | Not applicable |

#### K-C01-01 · Spitfire Q — the array family
- **Class** K3 · **Source** catalogue, ART p. 1 · **Lesson** 027
- **Known** Four confirmed array LCR models across two sizes and two depths; the family also includes the Cloud, A6, A4 and Diablo as separate products.
- **Missing** Per-model polar and coverage data, model-specific cabinet dimensions in the knowledge layer, and the manufacturer's statement of which Q models share a cabinet family.
- **Status** Structure only. No characteristic is asserted.

#### K-C01-02 · Evolve — the surround and array family
- **Class** K3 · **Source** catalogue, ART p. 1 · **Lesson** 027
- **Known** Small surrounds through to three confirmed array models; used for surrounds and, in larger sizes, screen duties.
- **Missing** Model-specific output and coverage evidence, and the manufacturer's application guidance per model.
- **Status** Structure only.

#### K-C01-03 · Architect — the in-ceiling family
- **Class** K3 · **Source** catalogue · **Lesson** 027
- **Known** Overhead and in-ceiling products, including a shallow PAS variant and a MkII revision. No array models.
- **Missing** Installation depth requirements and the manufacturer's coverage guidance per model.
- **Status** Structure only, except K-C01-03a.

#### K-C01-03a · ARCHITECT 4-2 Mk II and Spitfire Cloud — shared knowledge
- **Class** K3 · **Source** product authority confirmation (23 December 2026), workbook `Specs Spitfire Q series!J`, Artcoustic SL Architect Series Owner's Manual p. 5 (SL ARCHITECT 4-2 MKII), workbook "1. New specs Dolby Style 19-11-2026.xlsx", worksheet `UPS Spitfire Quasi Array` cells I13–I16 (Spitfire Cloud). Manual and I13–I16 content as supplied by Paul in ADI-WRITER-03B.2, not independently extracted
- **Manufacturer wording** Manual: "Using an angled driver array for precise coverage and improved localisation." Workbook: a purpose-designed directional driver array, four 3-inch long-throw drivers and dual ring-radiator high-frequency units on an angled acoustic baffle.
- **Known** Technically equivalent for Sound Proof. 100 Hz to 20 kHz, 97 Hz at -6 dB, 90° x 45°, 98 dB at 1 W, 4 ohms, 120 W, 114 dB continuous and 120 dB peak at 1 m, four 3-inch drive units and two 1-inch ring radiators. Held once in `adiWorkbookSpecs.js`.
- **Principles** Angled driver array, directional driver array, angled acoustic baffle, controlled directivity, overhead sound directed towards the listening area, high sensitivity and output, suitability for immersive overhead channels, shallow architectural integration, better localisation as an aim, and coverage read with mounting position and seating geometry. Held once in `productSheetContext.js`.
- **Qualifications** Complete seating coverage needs the published results. Fit in a restricted ceiling void needs recorded installation evidence. Neither product is one of the seven array models in K-B04-04, so line array, quasi line array and time-aligned array are never used. The worksheet's title is not an approval of quasi line array wording. The 132 dB and 138 dB workbook entries are not approved.
- **Identity** Two catalogue products, two names, never linked in customer copy. The original ARCHITECT 4-2 (`Specs Architect Series!D`) is separate.
- **Status** Approved for selection.

#### K-C01-04 · Soundbar family
- **Class** K3 · **Source** catalogue, DIA pp. 3–4 · **Lesson** 027
- **Known** Six soundbar products spanning compact and high-output variants, mono and LCR formats.
- **Missing** The manufacturer's stated application boundary between Multi, C-1 and HSPL, and verified dispersion for each.
- **Status** Structure only.

#### K-C01-05 · Subwoofers
- **Class** K3 · **Source** product owner confirmation (21 December 2026), catalogue, ART p. 2, SCR p. 4 · **Lesson** 002
- **Known** All current Artcoustic subwoofers use sixth-order bandpass enclosures. Three 12-inch models; SUB3-12 is the reference footprint used by Stage 1 feasibility.
- **Missing** Manufacturer installation and venting guidance per model.
- **Status** Construction confirmed. Bass performance remains with P14, P18, P19 and P20.

#### K-C01-06 · Treatment
- **Class** K3 · **Source** catalogue · **Lesson** 009
- **Known** The Abfuser is the specified treatment product and has its own inclusion control.
- **Missing** Manufacturer performance data for the treatment itself.
- **Status** Structure only.

**Precise information the manufacturer or product owner could supply:** per-model polar and coverage data; application guidance distinguishing the soundbar formats; installation depth and venting requirements per subwoofer. See section 13 for outstanding permissions and product scope.

---

## 8. Part D — experienced designer judgement

Supplied and approved by the product owner in ADI-KNOW-01B. These are editorial and professional principles. They are never calculation, selection or grading rules.

| Ref | Principle | Where it lands |
|---|---|---|
| D01 | A larger or more expensive loudspeaker is not automatically the appropriate specification. | 027, 029 |
| D02 | An appropriately specified compact cinema is a complete and successful cinema in its own right. | 029 permanent principle |
| D03 | Selection reflects the actual application, brief, screen width, listening distance, coverage and objectives. | 027, K-B02-01 |
| D04 | Celebrate additional capability without diminishing products that lack it. | 029, 008 |
| D05 | Explain what the customer will experience before introducing engineering detail. | 001, 005, 013 |
| D06 | A viewing angle is an engineering input; the client explanation communicates scale and involvement. | 001, K-A11-01 |
| D07 | Additional equipment is explained through the value of the decision. | 009, 002 |
| D08 | Good positioning and thoughtful design can improve a result without more equipment. | 005, K-A04-02 |
| D09 | Exceptional verified results are commercial opportunities when translated into benefits. | 012 |
| D10 | A knowledgeable designer knows when a technical explanation is worthwhile and when to leave it unsaid. | 022, 019 |

D10 is the governing restraint on this entire reference. Knowledge exists to make writing better, not longer.

---

## 9. Claim qualification register

Every manufacturer claim reviewed in ADI-KNOW-02A, with its standing.

| Claim | Classification | Standing |
|---|---|---|
| Arrays are universally superior | X-excluded | No classification establishes superiority |
| Coverage is identical throughout a room | X-excluded, engineering review needed | No seat-by-seat evidence exists |
| Lower distortion follows from sensitivity | X-excluded | Sensitivity establishes no distortion |
| Reference level is achievable in any room | X-excluded | Capability is scoped to the published result |
| Bandpass construction gives deeper extension | X-unverified | Needs model-specific evidence |
| Bandpass construction gives greater durability | X-excluded | No comparative evidence |
| Flush mounting causes a 2–3 dB loss | X-excluded as a general rule | Illustrative comparison only; no correction factor |
| Flush-mounted loudspeakers cannot be angled | K4 conditional | Depends on the actual mounting |
| On-wall installation guarantees lower cost | X-excluded | Project-specific cost evidence required |
| Treatment removes boundary interaction entirely | X-excluded | Treatment alters interaction; it does not remove it |
| Spare playback headroom derived from the target and capability gap | X-excluded | The gap is the allowance already spent. See K-A07-05 and lesson 030 |

### Conflicts and overlaps recorded, not resolved by adoption

| Topic | Position taken here |
|---|---|
| ART p. 4 flush-mount comparison vs WAL p. 3 boundary discussion | Both conditional. No transferable correction from either, and no single figure adopted. |
| ART p. 3 sensitivity framing vs lesson 028 | Lesson 028 governs. Sensitivity explains how the level is reached, nothing more. |
| ART p. 1 array framing vs P17 coverage scope | P17 governs coverage. Array classification promotes subject 12 only. |
| ARR p. 3 historical ratings (120/300 W, 96/100 dB, 116/125 dB) | X-historical. Current comparable specifications required before any use. |
| FOC p. 3 Level 1 example distances (1.5/2.7/4.6/6.9 m) | X-historical, retired as model limits. |
| VAL p. 4 upfiring eligibility at lower levels only | K5, edition-specific. Verify against current authority. |
| VAL p. 3 clearance thresholds | K5. Verify the definition and strictness before quoting. |
| DYN p. 4 and FOC p. 3 minimum and recommended dBC figures | Examples to verify, never a substitute for the selected target. |
| SCR p. 2 150 mm and 300 mm clearances | K4, verification required. |

---

## 10. Engineering scope separation

Knowledge never merges these, and no record above may borrow one to support another.

| Result | Meaning | Where it lives |
|---|---|---|
| P14 | Output capability at the reference position | Published engineering |
| P18 | Bass extension on the selected basis | Published engineering |
| P19 | Reference-seat bass response | Published engineering |
| P20 | Bass consistency across seats | Published engineering |
| P17 | Design coverage and measured tonal equivalence | Published engineering |

A bass paragraph may explain placement using K-A07-01 and K-A08-01 and then state the published P19 and P20 results. It may not derive one from the other, and it may not present a consistency gain as an output gain.

---

## 11. Writing and language observations

Reviewed for editorial value as well as technical content. These are observations, not lessons; none is approved for production, and none becomes a template.

**Useful explanatory moves**

- A familiar listening difficulty introduces a design decision, without assuming a hearing problem (E-DIA-01).
- One property is compared through a bounded analogy: spotlight and floodlight for distribution, never for output or frequency (E-ARR-01). The light-beam analogy is a teaching aid, not an acoustic model.
- A small visible detail makes configuration concrete: the rear-panel sockets explain independent adjustment (E-BAS-02).
- A physical choice the customer already understands carries the value of deciding early (E-VAL-01).
- Two short questions separate level from reach, each with its own listening consequence (E-USE-03).
- A decision to omit equipment, grounded in a real constraint, reads as professional advice (E-SPA-03).
- A constraint that protects another part of the design shows two disciplines working together (E-SCR-02).
- The designer's influence is bounded honestly against the mix (E-DIA-03).

**Terminology**

Screen for the physical screen; picture or image for what is displayed; seats rather than listening positions; dialogue where intelligibility is the subject; projection screen size is always width (lesson 017).

**Language to avoid or qualify**

Manufacturer superlatives and universal claims; comparisons that manufacture an inferior alternative; sensitivity-to-quality shortcuts; figure-led openings; "reference level" without scope; "future-proof"; "foundation"; anything exposing the assessment, the evidence or the writing process (lesson 019); em dashes and stock connectives (lesson 020).

**On the proposed lesson "Explain the engineering behind the product"**

It overlaps substantially with 009 (additional equipment), 027 (scalability), 028 (sensitivity) and 029 (positive positioning). The transferable value is better carried by the Part B knowledge above, which gives the writer something to understand rather than a fifth instruction about how to explain it. **No ADI-LANG-030 is introduced at this stage.**

Two genuinely distinct candidates are recorded for separate future approval, both from USE: **E-USE-03**, separating impact from depth in plain words, and **E-VAL-01**, the cost-neutral starting point. Neither is implemented, and neither has an assigned id.

---

## 12. Writer integration

Both writers are served from one executable catalogue of fifty-five reviewed records in
`base44/shared/adiLanguage/adiKnowledge.js`, offered on the fact each record states and
within four records and two per section. The twelve records named here in the earlier
revision remain the core of that catalogue; ADI-KNOW-03 added the rest. See §12A for the
activation status and for what deliberately remains inactive.

Each record declares the verified signals that qualify it. A record whose signal is not
stated is never offered, and a record that states a project result is never generalised.
Subject membership and lesson slots stay independent. No document is fetched at runtime.
New records require explicit review and a selection test.

The constraint that must survive any implementation: knowledge makes an eligible observation better explained. It never makes an ineligible one eligible.

---

## 12A. Activation status (ADI-KNOW-03)

**Eighty-seven records documented, fifty-five executable.** Every executable record is
approved, states one principle, names its source and its qualifying signals, and is
covered by a selection test.

### Activated in ADI-KNOW-03

| Record | Title | Class | Source | Offered when |
|---|---|---|---|---|
| K-A02-02 | A nearby subwoofer and the picture | K4 | SCR p. 3 | the design records a subwoofer against the screen |
| K-A02-03 | Objects are not cabinets | K4 | SPA p. 3 | the design carries more channels than independent positions |
| K-A04-04 | Electronics after layout | K4 | SPA p. 5 | additional equipment is part of the design |
| K-A06-02 | Coverage is not measured tone | K1 | USE pp. 3, 7 | loudspeaker groups differ in model or size |
| K-A08-04 | Independent outputs and routing | K4 | BAS p. 4 | the design states more than one subwoofer and a front/rear arrangement |
| K-B09-01 | Dialogue is the foundation | K1 | ART p. 3; DIA p. 2 | the brief records shared family use |

Each is a conditional design application or a general principle that only becomes useful
once the design states the condition it is about. None states a project result, and none
claims a performance outcome.

### Remaining inactive records, reconciled

| Category | Count | Why it stays inactive |
|---|---|---|
| Duplicate of an approved lesson | 13 | The guidance is already delivered by an approved editorial lesson, so activating the record would duplicate it and compete for the same specialist position. |
| Project-specific evidence (K5) | 8 | They describe required evidence relationships for a specific design, not transferable understanding, and are never generalised. |
| Withheld or excluded claim | 5 | Each needs evidence that does not exist here, or would establish a comparison the sources do not support. |
| Structure only (product families) | 5 | They record family structure and assert no characteristic. Product identity is read from the catalogue authority instead. |
| Workflow material | 1 | Internal process, never customer knowledge and never proposal prose. |

**No approved, fact-gated, non-duplicate record remains inactive.** The activation is
complete: what is left inactive is left inactive deliberately, and each reason is
recorded against the record itself.

### Section breadth

Selection caps each primary section at two records (`ADI_KNOWLEDGE_SECTION_CAP`), so the
specialist understanding reaches several parts of a document instead of being spent on
one. The first-choice record of the reference designs is unchanged by the cap.

---

## 13. Missing sources and questions for the product owner

1. TEC covers all eleven titles. Check original graphics or videos before relying on details beyond the reviewed text.
1. Per-model polar, coverage and directivity data for the seven array models, and whether any two share a cabinet or array geometry.
2. Current model-specific Dolby tool listings if needed for client copy.
3. Approved customer wording and applicable models for design heritage and hand manufacture.
4. Application boundaries between the six soundbar products.
5. Installation depth and venting requirements per subwoofer and per in-wall product.
6. GET pp. 2–3 of the published-size edition, to complete the workflow read.
7. Visual passes outstanding: DYN pp. 3–7, SPA pp. 2–4, SCR pp. 2–4, ARR pp. 2–5, FOC pp. 2–5, USE pp. 3–18, WAL cover, GET pp. 2–6.
8. Whether Education Issue 04 exists at all; nothing in the library or the sources establishes it.

---

## 14. Cumulative maintenance

"Add this to ADI Knowledge" is a recognised development instruction, in the same class as adding to the Standing Requirements Register or to ADI Language. It means:

1. **Classify** the observation as K1 to K5, or place it in a withheld state.
2. **Identify** its source: document, revision and page or section.
3. **Check** it against existing knowledge and against the evidence authorities it must not contradict. Resolve a conflict rather than holding two contradictory records.
4. **Consolidate** into an existing subject and record where the principle already exists, adding the new source rather than a second record.
5. **State conditions and exclusions** explicitly, including the evidence a project-specific statement would need.
6. **Approve** it explicitly. `proposed` and `withheld` are honest states, not failures.
7. **Assign** the next stable reference in the subject, and record the revision.
8. **Extend** both writers only through an approved later implementation, never by editing a prompt directly.

A dealer's project preference and a customer's requirement stay with that project unless separately approved and generalised. Frequency of mention is never a reason to promote a record.

---

## 15. Carried limitations

Recorded so they are not mistaken for resolved. ADI-LANG-01B is not reopened by this document.

- **Original 01A baseline.** The historically measured selections were Proposal 005, 010, 013 and Design Intent 001, 002, with identical section requests unable to respond to project facts. That remains the original baseline.
- **Provenance of the 01B BEFORE table.** The measurement output did not identify its comparison revision, so its before-column must not be described as the original baseline.
- **Prompt totals.** The ADI block counts and the whole-prompt counts measure different things, and no revision-identified component breakdown exists for the Design Intent growth.
- **Regression evidence.** Four executed failures were reproduced against baseline; the wider suites were count-matched only. Two suites cannot execute and remain unverified, not passed.
- **Source completeness.** Two pages of GET and several visual passes remain unread, and Education Issue 04 is absent from the inventory.
- **Commercial editorial acceptance** of ADI-LANG-01B remains outstanding and is unaffected by this document.
- **ADI-LANG-012 selection limit — RESOLVED as a selection correction; the wider ADI-KNOW-03 workstream remains open.** Confirmed during REPORT-08E and carried forward explicitly. ADI-LANG-012 is an important, eligible commercial lesson, and on a design that genuinely states the exceptional bass consistency it addresses it ranked fourth of twenty-three candidates in the Client Proposal path and fourth of twenty-four in the Technical Report Design Intent path, against the existing three-lesson ceiling, so it never reached the writer. The rank was not attributable to REPORT-08E: that work changed neither this lesson's signals nor its score, and ADI-LANG-030 ranked ninth and eleventh in the same two paths whether or not the new `published_output_assessment` condition was present. The finding was that the ceiling, not the catalogue, was the binding constraint: an approved lesson could be more relevant than three others and still be silent.

  It is now closed inside the language authority, and not by the two routes that were ruled out. No ranking adjustment was made and no lesson was promoted, reweighted or added. Meeting the evidence classification of the project's own published results counts as one verified characteristic, worth exactly what one characteristic already was, and where that lesson and a broader lesson on the same subject would both be sent the broader one steps back and remains available as a substitute, so the position is paid for by redundancy rather than taken from a different question. The three-lesson ceiling and its character ceilings are unchanged. `test/adi-lang01b-project-aware-selection.test.mjs` records the delivered outcome and `test/adi-know-03-exceptional-coverage.test.mjs` proves it in both assembled prompts, that a modest or merely notable design receives nothing, and that the ceilings, the writer input and its fingerprint are untouched.

  This closes the selection limit only. It is preparatory to ADI-KNOW-03: the Education Library knowledge activation and the coordinated commercial intelligence workstream remain open, and no further record is approved by it.

---

## 16. Revision history

| Version | Date | Change |
|---|---|---|
| ADI-KNOW-01B · Draft 1 | 2026-12-21 | Master reference established. Part A from eleven Education publications, Part B from the manufacturer report and the product authority, Part C product structure, Part D ten approved designer principles, claim qualification register, maintenance procedure. Documentation only. |
| ADI-KNOW-01B · Draft 2 | 2026-12-21 | Added TEC source notes and conditional context for B11–B13. No new approved claims. |
| ADI-KNOW-01B · Draft 3 | 2026-12-21 | Product owner confirmed bandpass construction across all current Artcoustic subwoofers. |
| ADI-KNOW-01B · Draft 4 | 2026-12-21 | Product owner confirmed sixth-order bandpass construction for all current Artcoustic subwoofers. |
| ADI-KNOW-03 | 2026-12-21 | Connected selected background principles to both writer prompts. |
| ADI-KNOW-04 | 2026-12-21 | REPORT-08E. K-A07-05 records that a published output capability is assessed after the equalisation demand and safety margin are deducted, so the gap to the selected target is never spare playback headroom, spare capacity or a reserve still in hand, and output capability is never presented as available at the extension frequency. Approved and permanent, offered as background context for bass writing. Registered as X-excluded in section 9. No engineering calculation, product selection rule or published result changed. |
| ADI-KNOW-05 | 2026-12-21 | REPORT-08E refinement. K-A07-05 now carries the positive explanatory principle (capability is specified with allowance for the equalisation this room needs and the safety margin, so the target is met in the room) rather than the prohibition alone, and its relevance is narrowed from subwoofer count or a strong bass grade to one condition: `published_output_assessment`, stated only where the Parameter 14 assessment published both the selected target and the post-equalisation capability. A design with a subwoofer but no published pair receives nothing. The prohibition half is now a permanent protection in the ADI Language principles block, so it no longer depends on selection. Selection limit unchanged at four. No engineering calculation, product selection rule, published result, fingerprint or stored narrative changed. |
| ADI-KNOW-05B | 2026-12-21 | ADI-LANG-012 exceptional engineering result selection correction, recorded as preparatory to ADI-KNOW-03. Closed the section 15 selection limit inside the language authority: meeting the evidence classification of the project's own published results counts as one verified characteristic, and same-subject redundancy pays for the position. No lesson added, promoted or reweighted; no ceiling, relevance signal, eligibility rule, engineering calculation, published result, fingerprint or stored narrative changed. The wider ADI-KNOW-03 workstream is not complete. |
| ADI-KNOW-05A | 2026-12-21 | REPORT-08E close-out. Recorded the ADI-LANG-012 selection limit in section 15 as an explicit outstanding requirement for ADI-KNOW-03, with the confirmed finding that an important, eligible commercial lesson can rank fourth of twenty-three (and twenty-four for Design Intent) against the three-lesson ceiling and never reach the writer. Documentation only: no lesson, score, signal, gate, selection order, ceiling or writer behaviour changed, and no ranking adjustment was introduced. |
| ADI-KNOW-06 | 2026-12-21 | ADI-KNOW-03 completed. Six reviewed records activated (K-A02-02, K-A02-03, K-A04-04, K-A06-02, K-A08-04, K-B09-01), taking the executable catalogue from forty-nine to fifty-five, and a per-section breadth cap added so the specialist understanding is spread across a document. Every remaining inactive record is reconciled by category in §12A, and no approved, fact-gated, non-duplicate record is left inactive. No engineering calculation, product selection rule, published result, fingerprint or stored narrative changed. |

# REPORT-07B — Implementation checkpoints

Each checkpoint is closed and verified before the next begins. A closed checkpoint
lists exactly what it changed, the evidence that verified it, and what it
deliberately leaves to a later checkpoint.

---

## REPORT-07B.1 — Typography hierarchy and printed font sizes — CLOSED

### Authority used (unchanged)

`src/components/report/typography/reportTypography.js` remains the single
authority. `REPORT_TYPE_ROLES` and `reportTypeSize(role)` were not altered: no
role, size, weight, tracking, leading, case or colour was introduced or changed.
The checkpoint removes local numbers that bypassed that authority; it does not
add a second typography system.

### Surfaces now reading their size from the role table

| Surface | Role(s) adopted |
| --- | --- |
| `report/technical/TechnicalParameterCard.jsx` | caption, parameterTitle, keyResult, body, tableContent (already role-based; verified) |
| `report/technical/TechnicalCategoryBanner.jsx` | sectionHeading, caption (already role-based; verified) |
| `report/ReportPrintStyles.jsx` | page title consolidated onto the canonical page-heading block |
| `report/projectReport/AdiPillarHighlightsPage.jsx` | sectionHeading, body |
| `report/projectReport/AdiPillarParameterRow.jsx` | parameterTitle, caption |
| `report/projectReport/ProjectReportSystemOverview.jsx` | tableHeading, body, caption |
| `report/technical/BassResponseGraphSection.jsx` | sectionHeading, body, caption |
| `report/technical/TechnicalPerformanceSummary.jsx` | pageHeading, caption, tableContent |
| `report/technical/AsdrCategorySection.jsx` | sectionHeading, tableHeading, caption |
| `report/P19RspGraphContent.jsx` | body, caption |
| `report/Rp22SeatCoverageSentence.jsx` | body |
| `report/ElevationDrawing.jsx` | drawingLabel |
| `report/PlanViewDrawing.jsx` | drawingLabel |

The `drawingLabel` role was previously defined but consumed by nothing; the
elevation and plan drawings now bind to it, so drawing annotation prints at the
approved 9 pt.

### Duplicate override removed

`ReportPrintStyles.jsx` stated the Technical Report page title twice. Both blocks
already resolved to `var(--report-page-heading-size)`, so the printed size was
correct, but weight, tracking and leading disagreed. The earlier block now carries
only the brand colour; family, size, weight, tracking and leading are stated once.

### Page-fit budget

`technical/productJustification/parameterPageBudget.js` already measures the
printed body: `BODY_LINE_MM = 5.4` (11 pt at 1.4 leading) and
`CHARS_PER_LINE = 78`. No budget was weakened and no typography reduced. A page
that no longer fits carries a shorter justification tier or a continuation page,
as the budget's own contract states.

### Verification

- `node --test test/report07-typography-hierarchy.test.mjs` — **10/10 pass**
  (roles and sizes, single face, case rules, exposed recipes, parameter card
  binding, banner and page-heading binding, budget measuring the printed body,
  three cards still fitting one A4 frame, register recording the hierarchy).
- Pagination and page-fit suites — **20/23 pass**. The three file-level failures
  are environment limits in files this checkpoint did not touch: `vitest` is not
  installed for `project-report-presentation-fixes` and
  `print-header-logo-sizing`, and plain `node` cannot resolve the `@/` alias for
  `report04-product-justification`. Same cause for the two earlier failures
  (`report07-p18-result-box` needs a `.jsx` loader; `asdr01-1-contribution`
  cannot resolve `@/components`).
- Import guard: every file using `reportTypeSize(` imports it.
- No partially applied replacement remains: the one conversion attempted on
  `ScreenWallConstructionGraphic.jsx` was reverted, so that file is byte-identical
  to its pre-checkpoint state.

### Deliberately carried forward (with reasons)

1. **Dense supporting blocks below the approved floor** — `TechnicalAsdrRecommendations`
   (6.5–8 pt), `ScopedAsdrSummary` (7 pt), `PrintP5Content` (7.5–8.5 pt),
   `PrintP9Content` (7.5–8 pt), `PrintAcousticTreatmentContent` (8–9.5 pt),
   `ClientAcousticTreatment` (8–10 pt), `AbfuserPlanDrawing` (7–10 pt), and the
   compact sub-labels in `TechnicalPerformanceSummary` (12 pt). Raising these to
   their approved roles reflows fixed-height print frames and forces
   re-pagination. They belong with **B.4**, which the agreed sequencing places
   after the drawing corrections have settled, and where page fit can be verified
   against the re-composed pages rather than guessed from source.
2. **`ScreenWallConstructionGraphic.jsx`** — an A4 sheet authored in `viewBox`
   units and scaled to the page width (`viewBox 0 0 794 1120`, `w-full h-auto`).
   Its `fontSize` values are drawing units, not points; a literal 9 pt binding
   would enlarge every label by roughly half inside hard-coded panel geometry and
   26-unit schedule rows, creating collisions. Correct treatment is conversion
   through the sheet's own scale factor together with its row spacing and panel
   geometry — that is drawing work, so it moves to **B.2**.
3. **Final visual acceptance** — no claim is made from source inspection,
   compilation or tests. Acceptance still requires one complete exported
   Technical Report inspected against the live System Designer.

---

## REPORT-07B.2 — Drawing accuracy, cabinet dimensions and elevation artwork — CLOSED

Implementation complete. Visual acceptance is outstanding and is stated as such
below; nothing here is claimed as visually accepted.

### 1. Screen-wall sheet typography — COMPLETED

The B.1 carry-forward is closed. The sheet is authored in drawing units
(`viewBox 0 96 794 1024`) and fitted, whole, into the drawing page's content
rectangle (190 × 232 mm inside the A4 frame). Its aspect is narrower than that
rectangle's, so the fit is **height-limited**: one drawing unit prints at
232 / 1024 = 0.2266 mm, which is why a `fontSize={LABEL}` of 9 printed at about
6 pt.

| What changed | Detail |
| --- | --- |
| Conversion authority | `MM_PER_UNIT` now derived from the real fit (`CONTENT_HEIGHT_MM / VISIBLE_VIEWBOX_HEIGHT`), not from the page width. `LABEL` 14.01, `CONTENT` 15.57, `HEADING` 28.03 sheet units, all read from `reportTypeSize(role)` — drawingLabel 9 pt, tableContent 10 pt, pageHeading 18 pt |
| Dimension labels | Leading and the white backing box are derived from the label's own size (previously a fixed 10-unit leading and 4.8 units per character) |
| Top dimension chains | The three chains sit 22 units apart, which holds one printed line and not two: they are now single-line (`ROOM WIDTH 4.50 m`) |
| Screen data / LCR clearance panels | 123 units tall, rows on the label pitch, header clear of the panel's top rule |
| Equipment schedule | Rows 18 units, table at y 800 |
| Sub bottom heights | Printed as one line (`Sub bottom heights: SUB1 0.30 m · SUB2 …`), so the block below the schedule has a fixed shape whatever the subwoofer count |
| Construction notes | Wrapped to the sheet's own text column at the label's printed size (98 characters), five lines, flowed from the measured line count |
| Notes guard | The upward shift can no longer lift the block above the schedule it follows |

Fit verified numerically for every schedule length from three to seven rows
(three LCR plus up to four subwoofers): the last note baseline clears the frame
rule by 7.5 units (1.7 mm) in the worst case, and the shift guard never engages.
No drawing geometry changed — wall, screen, cabinets, acoustic-centre band,
positions, dimension chains and the page's own height limit are untouched.

### 2. Speaker rotation and cabinet dimensions — ALREADY CORRECTED, VERIFIED

Reconciliation of the four confirmed findings against the current source. No
correction was re-implemented, because each is already in place.

| Previous finding | Current source | Evidence |
| --- | --- | --- |
| P2 subwoofer selector discarded model and rotation | corrected | `selectClientP2SystemArchitecture.js` carries `model` and `rotationDeg` for every enabled instance |
| Generic fallback footprint 270 × 82 mm | corrected for identified models | `ReportSpeakerMarker.speakerCabinetDimsM` reads `getSpeakerModelMeta(model)`; the 270 × 82 fallback now applies only to an unrecognised model |
| Authoritative SUB2-12 plan footprint 500 × 255 mm | confirmed | registry `sub2-12`: `widthMm 500`, `depthMm 255` → plan footprint 500 × 255 |
| Report yaw reader did not recognise saved `rotation.y` | resolved by design | `savedSpeakerYawDeg` reads the plan's own authorities: LCR from the design's `buildLcrAngleInfo`, everything else from `resolveSpeakerYaw`; `rotation.y` is deliberately excluded there as an unreliable default object (`speakerAimResolver`) |
| Subwoofer rotation | carried and applied | `ClientP2SystemArchitecture` turns the registry footprint by `rotationDeg` (a quarter turn swaps width and depth) |

**Consumer chain demonstrated:** P2 → `selectClientP2SystemArchitecture` →
`ClientP2SystemArchitecture` → `speakerCabinetDimsM` → registry. P7 →
`ClientP7FrontWides` → `ReportSpeakerMarker` (`view="plan"`) → the same registry
and the same aim authority. Plan drawings, elevations and sections import the
same single marker component, so no second drawing system exists.

**Comparison with the System Designer plan:** both resolve orientation from
`resolveSpeakerYaw` (the plan through `rvAiming.js`) and both size cabinets from
the same registry, so the report draws the plan's own geometry.

**One stated divergence:** P7 carries no LCR-aim input, so its FL/FR draw at the
front-wall reference. That matches P2 and the plan whenever the LCR aim mode is
flat; under an angled LCR aim, P2 rotates the front pair and P7 does not.

### 3. Elevation artwork quality — COMPLETED (targeted, local to three sheets)

**Mechanism, re-confirmed in the installed renderer:** html2canvas's
`SVGElementContainer` sets the cloned SVG's `width`/`height` to the element's
**layout** bounds, serialises it to an image and draws that bitmap into the page
canvas at the capture scale. The drawing is rasterised once at layout resolution
and then enlarged, which is why raising the page's capture scale never added
drawing detail.

**Correction:** new `src/components/library/drawingCaptureRaster.js`. On the
three detailed drawing sheets only, inside the capture clone, each inline SVG is
rasterised at that page's capture scale using the proven technique (serialise →
blob → image → canvas), and put back as an image of exactly the same layout box.

- Applied on **both** capture paths: `preparedReportRaster.js` (the prepared
  page raster) and `compositionCapture.js` (the independent per-page clone).
- Every other page of the report, and the source document, are untouched.
- Bounded to 3200 px on the longer edge; a drawing that cannot be rasterised
  keeps its inline SVG, so the established path always still runs.
- No global capture resolution change: the three sheets keep the approved 3×.

### Verification

- **Full application compilation** (`npm run build`): clean, run after all
  changes in this checkpoint.
- **`test/report07b2-drawing-capture.test.mjs`** (new) — 4/4: the correction never
  reads a page that is not a detailed drawing sheet, leaves a drawing without
  inline SVG alone, ignores a missing page or clone, and reuses the approved 3×
  scale.
- **`report06-2-drawing-capture-resolution`, `report07-typography-hierarchy`,
  `permanent-requirements-guard`** — 25/25 pass.
- **`technical-report-pagination`, `report05b1-page-fit-and-about`,
  `report03b-capture-geometry`** — pass. `report04b-export-diagnostics` reports 7
  failures, all wording drift in the diagnostic brief ("not reported by this
  browser" against the test's longer phrase) in files this checkpoint did not
  touch (`diagnosticBriefBuilder.js` and `exportDiagnostics.js` are unmodified in
  the working tree).
- **`report07-p18-result-box`** cannot run under plain `node` (`.jsx` loader): its
  subject is B.3, and the failure is an environment limit.

### Outstanding — visual acceptance only

1. One complete exported Technical Report, compared with the live System Designer
   plan, for the screen-wall sheet at its printed size.
2. The same export for P2 and P7 orientation and subwoofer proportions.
3. The three elevation sheets at 2× against 3×, to confirm the lowest scale that
   preserves the required visual quality.

No claim of visual acceptance is made from source inspection, compilation or
tests.

---

### Outstanding from the other checkpoints (not started)

- **B.3** — P18 result box, annotation overlaps (pages 10, 11, 24), physical seat
  ordering.
- **B.4** — page composition (pages 3 and 39), the sub-floor typography blocks
  listed under B.1, and the pagination that follows.

---

## REPORT-07B.3R.3 — Consistent loudspeaker orientation authority

### Accepted from B.3R.2 (must be preserved)

P5 model-specific cabinet icons; P7 complete LCR representation and annotation
correction; P9 recessed ceiling cabinet representation and acoustic reference
point leaders; page 24 rear speaker annotation layout; P18 result presentation;
improved elevation artwork quality. The other 42 pages were pixel-for-pixel
unchanged.

### The defect

The same cinema design was drawn with two different front-stage orientations:

- P12 (page 6), P2 (page 8) and P5 (page 9) drew the front left and right
  cabinets square to the screen.
- P7 (page 10) and the technical room plans (pages 22–24) drew them angled.

### The demonstrated cause

The shared marker (`ReportSpeakerMarker`) already resolved orientation, but a
front cabinet's yaw came from a resolved `lcrAngleInfo` pair that each consumer
had to supply. Only P7 was given it:

- P2's **print** page data omitted `lcrAimMode` entirely (the screen page had it),
  so `buildLcrAngleInfo` returned `{L:0,R:0}` and the printed front pair drew flat.
- The P5 snapshot and the P12 plan carried no aim context at all, so the marker's
  LCR branch fell through to `0°`.

Every consumer had the installed model and the reference seat; only the design's
aim was missing, and its absence was indistinguishable from a genuinely flat
design.

### The correction (one authority, not per-illustration patching)

- **One LCR yaw authority.** `resolveLcrYawDeg` in
  `src/components/utils/speakerAimResolver.jsx` resolves a single front cabinet:
  flat aim is exactly `0°`, angled aim is the yaw from that cabinet to the
  reference seat on the application's existing yaw convention. It normalises a
  negative zero, so a legitimate zero stays a zero.
- **No second calculation.** `buildLcrAngleInfo` (`buildProjectCadPayload.js`),
  which P7, the CAD export and the plan already read, now delegates to it.
- **The marker cannot default to straight.** `savedSpeakerYawDeg` accepts either
  the resolved pair or the design's aim mode with the reference seat, and resolves
  FL / FR through the same authority.
- **The design's aim now travels with the printed page.** `lcrAimMode` is carried
  into the P2 print data, the front-soundstage and non-screen print data, the P5
  snapshot (so screen and print pages share it) and through
  `ClientSplCapabilityPlan` to the P12 / P13 plan.

Unchanged: System Designer geometry and aim settings, engineering calculations,
saved designs, published evidence, artwork, dimensions, annotation layouts,
typography, branding, drawing proportions, capture resolution and export
architecture. Side / rear / wide orientation still comes from the wall-relative
aim authority, unchanged.

### Verification

- **Orientation parity, measured.** For FL at (−2, 0.30) m and FR at (+2, 0.30) m
  with the RSP at (0, 4.00) m and the design angled: P7's pair authority and the
  marker both resolve `L = −28.3930°`, `R = +28.3930°` (identical to 1e−12).
  Flat aim: `0°` on both paths. A side surround keeps its wall-flat `−90°`.
- **`test/lcr-orientation-parity.test.mjs`** (new) — 5/5: angled aim equals the
  authoritative yaw and is not straight; flat aim is exactly zero; angled aim with
  no reference seat invents no angle; the pair is equal and opposite; a cabinet at
  the reference seat resolves to `0°`, never NaN.
- **`permanent-requirements-guard`** — 8/8, including a new §8/§9 check that the
  printed P5 and P12 plan markers carry the design aim and that the P2, P12 and
  P13 print data carry it.
- **`report07b3-p18-presentation`, `report07b2-drawing-capture`** — pass.
- `project-report-presentation-fixes` and `print-header-logo-sizing` cannot run in
  this environment (they import `vitest`, which is not installed); unrelated to
  this change.

### Performance observation (recorded, not investigated)

The latest export completed in 67 s (previous: 55 s and 57 s). The visible
progress timer paused at nine seconds before resuming. Recorded against the
existing **REPORT-05E** progress-responsiveness issue. No export performance work
was started in this checkpoint.

### Outstanding — visual acceptance only

The actual newly exported Technical Report must be inspected for orientation
parity on P12, P2, P5 and P7 against the live System Designer plan. No claim of
visual acceptance is made from source inspection, parity measurement or tests.

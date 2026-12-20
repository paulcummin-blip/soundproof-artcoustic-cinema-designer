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

### Outstanding from the other checkpoints (not started)

- **B.2** — speaker orientation, installed cabinet dimensions, elevation artwork
  reproduction, plus the scaled screen-wall sheet's label conversion.
- **B.3** — P18 result box, annotation overlaps (pages 10, 11, 24), physical seat
  ordering.
- **B.4** — page composition (pages 3 and 39), the sub-floor typography blocks
  above, and the pagination that follows.

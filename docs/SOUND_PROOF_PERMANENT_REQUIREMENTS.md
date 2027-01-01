# Sound Proof permanent requirements

Standing application-wide requirements. They are not scoped to one report
revision, one document type or one project. They apply to every existing and
future feature.

Treat a violation of anything below as a **regression defect**, not as a new
feature request. Where a requirement conflicts with a local convenience, the
requirement wins.

Each section names the authority that enforces it today, so a future change can
be checked against the same place rather than against memory.

---

## 1. Typography and visual identity

- One shared Sound Proof typography authority governs every document surface.
- Didact Gothic is the approved typeface for reports and is used consistently.
- Font size, weight, line height, letter spacing and colour are defined per
  typographic role, not per component.
- Equivalent content uses equivalent typography throughout a document.
- A component never introduces its own face or an arbitrary size.
- Professional hierarchy is maintained across Technical Reports, Visual
  Reports, Speaker Design documents and Client Proposals.
- Official Sound Proof branding is preserved.
- Logo width matches the width of the primary strapline immediately beneath it.
- Both straplines are centred beneath the logo.
- The logo is never distorted, stretched or aspect-ratio altered.
- Branding is identical in preview, published application and exported document.

### The approved A4 printed hierarchy

REPORT-07. Type is chosen by ROLE, never by component. The role table in
`reportTypography.js` (`REPORT_TYPE_ROLES`, read through `reportTypeRole` /
`reportTypeSize`) is the single authority; a component names the role its text
serves and states no size of its own.

| Role | Size | Case |
|---|---|---|
| Document title | 24 pt | uppercase |
| Page heading | 18 pt | uppercase |
| Section heading | 14 pt | uppercase |
| Parameter title | 12 pt | sentence |
| Key engineering result | 16 pt | sentence |
| Body text | 11 pt | sentence |
| Product selection justification | 11 pt | sentence |
| Specified product names | 11 pt, emphasised | sentence |
| Table content | 10 pt | sentence |
| Table headings | 9 pt | uppercase |
| RP22 performance pills | 10 pt | uppercase |
| Drawing labels and dimensions | 9 pt | sentence |
| Secondary captions and metadata | 9 pt | sentence |

Text serving the same function prints at the same physical size on every page.
Where a page cannot carry its content at these sizes it gains a continuation
page or carries shorter wording: **the approved size is never reduced to make
content fit**. Weight, tracking and spacing are stated per role in the same
table; arbitrary combinations of size, bold, uppercase and letter spacing are
not acceptable.

**Enforced by**

| Concern | Authority |
|---|---|
| Roles, sizes, tracking, colours | `src/components/report/typography/reportTypography.js` (`REPORT_TYPE_ROLES`, `reportTypeRole`, `reportTypeSize`) |
| The hierarchy itself | `test/report07-typography-hierarchy.test.mjs` |
| Face tokens | `src/index.css` (`--font-report-heading`, `--font-report-body`) |
| Proposal typography | `src/components/proposal/typography/proposalTypography.js` |
| Logo width = strapline width | `src/components/report/useStraplineLogoWidth.js`, `src/components/report/printHeaderLogoSizing.js`, `test/print-header-logo-sizing.test.mjs` |
| Logo aspect ratio | `src/components/report/ReportPrintHeader.jsx` (height is always `width / logoAspectRatio`) |

A single consolidated face constant is the eventual target. The report tree
still carries local `FONT_BODY` / `BODY_FONT` / `HEADING_FONT` constants and
literal Didact Gothic strings, all resolving to the same face. They are
duplication, not a typography violation, and are consolidated only as part of a
focused change, never as speculative refactoring.

### RP22 performance pills

An achieved RP22 level is a principal visual element. The same level must be
immediately recognisable and readable at normal A4 reading size, and must print
at the same physical size on every page of every report.

- One printed pill presentation authority governs every printed pill:
  `src/components/report/rp22PillAuthority.js`. It states the physical printed
  width, height, font family, font size, weight, text alignment, internal
  padding, corner radius, border thickness, and the approved foreground and
  background colours (taken from the grade tokens, never restated).
- Geometry is stated in **millimetres**, because an issued page is a rasterised
  A4 sheet: a pixel box has no fixed physical meaning and previously printed at
  different sizes in different frames.
- The pill label is the approved performance-pill role (10 pt, uppercase).
  Prominence is achieved through the box, weight and contrast — never by
  enlarging text beyond the approved hierarchy.
- Every standard L1-L4 result pill uses that one presentation, throughout the ADI
  Design Highlights, the RP22 Performance Overview, system and product
  summaries, illustrated parameter pages, individual result cards, per-seat and
  room-scoped results, performance summaries and the detailed technical
  parameter cards.
- Primary-seat and RSP emphasis keeps the approved border treatment and never
  changes the standard pill dimensions.
- No local style, stylesheet override, SVG scaling, page-fit transformation or
  capture step may produce a materially different pill size.
- Analytical scales, charts and threshold diagrams keep their necessary
  structure but must not introduce an alternative style for a standard achieved
  level.
- There is one pill renderer. A consumer delegates to it; a parallel pill
  renderer or independent pill styling system is not permitted.
- The displayed level is always the authoritative published engineering result.
  Pill presentation never changes a calculation, grade, threshold, seat identity
  or ASDR score.

**Enforced by**

| Concern | Authority |
|---|---|
| Printed pill geometry, type and alignment | `src/components/report/rp22PillAuthority.js` (`RP22_PILL_PRINT`, `rp22PrintPillStyle`) |
| The one renderer | `src/components/ui/RP22GradingPill.jsx` |
| Level colours | `src/components/utils/rp22Colors.jsx` (`RP22_GRADE_TOKENS`) |
| Consistent printed dimensions | `test/permanent-requirements-guard.test.mjs` ("every printed RP22 pill takes one physical presentation authority") |

---

## 2. Document layout and pagination

- No content is ever clipped, truncated, overlapped or lost at a page boundary.
- Page breaks occur at deliberate, professionally appropriate locations.
- Headings stay with their associated content.
- Complete sections move to continuation pages where necessary.
- Font sizes are never reduced and content is never arbitrarily shrunk to
  conceal a pagination defect.
- Performance pills, tables and results follow consistent alignment grids.
- Actual printable page boundaries are validated before a document is issued.
- These rules hold regardless of room size, seating configuration or system
  complexity.

**Enforced by**

| Concern | Authority |
|---|---|
| Page frame and space budget | `src/components/report/technical/productJustification/parameterPageBudget.js` |
| Continuation pages | `src/components/library/reportContinuationComposer.js`, `src/components/library/technicalParameterContinuation.js` |
| Page fit evidence | `src/components/library/pageFitEvidence.js`, `src/components/library/reportPageIntegrity.js` |
| Capture validation | `src/components/library/compositionCapture.js` |
| Pill / result alignment | `src/components/ui/RP22GradingPill.jsx`, `src/components/report/ReportLevelValue.jsx` |

The space budget estimates card height from the same measures the print styles
use. **Any change to a printed card's body size must be made in the card and in
the budget together**, or the planner becomes optimistic and pages overflow.

---

## 3. Drawing accuracy and graphical quality

- Use the actual installed models, dimensions, positions and orientations.
- Never substitute a generic placeholder when authoritative model artwork exists.
- Use the correct representation for each viewpoint.
- Original drawing and artwork aspect ratios are maintained.
- Drawings and images are never stretched or distorted.
- Sufficient resolution is preserved for professional printed output.
- Unnecessary intermediate rasterisation and repeated resampling are avoided.
- Dimensions, labels and engineering annotations stay sharp, readable and free
  of collisions.
- Drawing improvements never alter authoritative engineering geometry.

### Authoritative drawing geometry

REPORT-07. There is ONE drawing authority. A report illustration reuses the
System Designer's own drawing components, model dimensions, saved positions and
saved rotations; it never invents a parallel drawing system and never infers a
default orientation when the design records one.

- The installed model's published cabinet dimensions set the drawn extent.
- The saved position and saved rotation place the cabinet; every speaker is not
  drawn horizontally.
- The representation matches the viewpoint: plan uses width and depth at the
  room's geometric scale, elevation and section use the dimensions projected
  into that view.
- Front, rear, side and overhead cabinets match the live System Designer.
- Analytical overlays, angle lines, performance colours and parameter-specific
  speaker visibility are preserved.
- A small analytical position marker may sit inside the real cabinet, but never
  replaces it.
- No speaker is added to an illustration that the parameter does not concern.
- Annotations are positioned from the rotated cabinet's actual extent, so a
  label never overlaps a cabinet, another label or an overlay. A label collision
  is corrected by moving the label, never the speaker.

**Enforced by**

| Concern | Authority |
|---|---|
| Model-specific geometry | `src/components/report/drawings/ReportSpeakerMarker.jsx`, `src/components/models/speakers/registry.jsx` |
| Artwork crop and fit | `src/components/report/elevation/elevationArtAuthority.js` |
| Capture resolution | `src/components/library/reportCaptureResolution.js`, `test/report06-2-drawing-capture-resolution.test.mjs` |
| Annotation lanes | `src/components/room/frontElevationAnnotationLayout.js` |
| Geometry authority (read only) | `src/components/engineering/savedGeometryAuthority.js` |
| One drawing authority | The report reuses `src/components/room/FrontElevation.jsx`, `src/components/room/SideElevation.jsx` and the plan capture; illustrations draw through `ReportSpeakerMarker` on the model registry's dimensions and the saved rotation |
| Illustration height on a parameter page | `src/components/report/technical/productJustification/parameterPageBudget.js` (50–55% of the printable content area) |

---

## 4. Engineering results and numerical presentation

- Angles and dB values display as whole numbers in dealer-facing reports.
- Displayed results round to the nearest integer, never down.
- Where both ends of a displayed range round to the same value, one value is
  displayed.
- Full calculation precision is preserved internally.
- Official RP22 criteria are never rounded or altered.
- Engineering explanations and product selection justifications derive from
  verified design evidence.
- Performance claims and product selection reasoning are never invented.
- Reports remain physically plausible, consistent with RP22 intent and credible
  to experienced cinema designers and calibrators.
- An additive score is stated as earned points. It is never presented as an
  earned/maximum pair, because the discrete maximum is the ceiling of one
  component only and the accepted methodology permits credits beyond it.
- Where a maximum is genuinely useful it names its precise scoring basis.
- A figure shown as a component of an additive score is presentational: the
  rounded display never drives a calculation, and the full-precision value is
  preserved.

**Enforced by**

| Concern | Authority |
|---|---|
| Whole-number presentation | `src/components/report/reportNumberPresentation.js`, `src/components/report/viewingAngleDisplay.js` |
| Product justification evidence | `src/components/report/technical/productJustification/productNarrative.js`, `productFacts.js` |
| RP22 values and levels | `src/components/utils/rp22/resolveRp22DesignValue.js`, `src/components/utils/rp22LevelDisplay.js` |
| ASDR contribution presentation | `src/components/report/technical/asdrContributionPresentation.js`, `AsdrContributionFooter.jsx` |
| Precision discipline | `docs/adi/ADI_ENGINEERING_PRINCIPLES.md` |

### The published engineering evidence is the single source of engineering truth

The authoritative published engineering evidence the live System Designer
produces is the only source of engineering truth for every downstream document.
That covers Technical Reports, Visual Reports, Speaker Designs, Client
Proposals, RP22 summaries, ASDR scorecards, and engineering illustrations and
their annotations.

- Every document reproduces the verified engineering state for its project,
  design version and engineering revision at the time of issuance.
- A report or document component never independently recalculates, reinterprets
  or reclassifies an engineering result. It reads the published evidence.
- An equivalent summary states the same authoritative result everywhere: the
  same assessment scope and the same reduction. A second aggregation rule for
  the same question is a defect, not an alternative view.
- A summary stated as "no lower than" is the lowest assessed result in its
  scope, and never a scoring aggregation of that scope.
- Previously issued documents are preserved when the live design changes.
- The engineering fingerprint, and every other relevant calculation fingerprint
  (bass, seat priorities, evidence revision), identify the exact evidence a
  document was issued from.

**Enforced by**

| Concern | Authority |
|---|---|
| Published engineering authority | `src/components/engineering/engineeringSummaryAuthority.js`, `src/components/report/reportEvidenceAuthority.js` |
| Equivalent-summary aggregation | `src/components/rp22/performanceOverviewPillarLimits.js`, `src/components/report/technical/designRatingPresentation.js` |
| Seat-scope floor reduction | `src/components/utils/rp22/seatScopeFloorAuthority.js` (the single reduction every floor statement uses), `test/asdr01-1-contribution-presentation.test.mjs` |
| Issuance identity | `src/components/report/reportSnapshotAuthority.js`, `src/components/report/useSavedReportFingerprint.js` |

---

## 5. System Health and application responsiveness

Every unexpected hang or failure is identifiable through System Health, with
enough evidence to investigate it. A dealer never has to send a screenshot
before the platform knows something went wrong.

- Monitor failures, exceptions, timeouts, unexpected stalls and foreground
  responsiveness.
- Record the affected operation, project, stage, duration, browser and relevant
  diagnostic evidence.
- Distinguish genuine failures from slow but successful processing.
- Keep elapsed timers and progress indicators responsive during foreground work.
- Progress indicators reflect genuine activity, never simulated progress.
- Diagnostic evidence is retained when an operation later recovers.
- Recovered operations are classified correctly and resolved incidents closed.
- Genuine failures are never concealed and success is never reported early.

**Enforced by**

| Concern | Authority |
|---|---|
| Operation lifecycle | `MonitoredOperation` entity, `base44/shared/systemHealth/operationMonitor.js` |
| Incident grouping | `base44/shared/systemHealth/incidentRecorder.js`, `notificationGroupKey.js` |
| Access journey | `AccessJourney` entity, `src/components/systemHealth/AccessJourneyArrival.jsx` |
| Export timing evidence | `src/components/library/exportDiagnostics.js`, `src/components/library/capturePerformanceTelemetry.js` |
| Watchdog | `base44/functions/runSystemHealthWatchdog/entry.ts` |

---

### Outer application scrolling and workspace height

- The System Designer workspace always contributes one full viewport of
  genuine layout height, so the outer application page always has the scroll
  range it needs to move the upper branding, project information, document
  controls and engineering status out of view, letting the designer maximise
  the working area and scroll back up naturally at any time.
- The workspace height is never derived from the current scroll position or
  from measured visible space: such a calculation can permanently prevent the
  workspace reaching the top of the available viewport.
- Independent left, right and navigation panel scrolling, linked centre-handle
  scrolling, divider resizing, all three view modes and the stacked fallback are
  preserved. No artificial spacers, additional scrollbars, global wheel or touch
  interception, per-screen pixel compensation or body-wide overflow changes.
- Authority: `--workspace-height` in `src/index.css`, consumed by
  `ViewModeLayout` and `ResizableTwoColumnLayout`.

---

## 6. Document integrity and verification

- Sound Proof has two principal dealer-facing documents: the Technical Report for designers and installers, and the separate Client Proposal for clients. The current Technical Report includes the consolidated visual and engineering material. The stored `project` report type is a compatibility identity, not a third document or prerequisite. Preserve historical document identities and issued PDFs.
- Report-derived proposal facts come only from the selected version's verified `reportEvidence`, never from live design or narrative fallback.

- Preview, issued PDF, downloaded PDF and Project Library document represent the
  same approved content.
- A report is marked ready only after successful generation, storage,
  registration and verification.
- Retries resume the incomplete stage without repeating completed work or
  creating duplicate documents.
- Previously issued documents remain intact.
- Source inspection, successful compilation and preview rendering do not
  establish final PDF acceptance.
- Presentation corrections are verified in the actual exported document.
- The tested output is confirmed to come from the intended source revision.

**Enforced by**

| Concern | Authority |
|---|---|
| Issuance and durability | `src/components/library/issuedDocument/`, `src/components/library/issuedDocument/issuedExportDurability.js` |
| PDF verification | `src/components/library/issuedDocument/verifyIssuedPdf.js` |
| Upload receipt | `src/components/library/issuedDocument/reportUploadReceipt.js` |
| Release identity | `base44/shared/systemHealth/releaseIdentity.js` |

### Design Intent actions on the Project Report (REPORT-07E)

- The Project Report offers BOTH Design Intent actions beside the heading: Edit
  Design Intent (a manual edit of the finished wording, no provider call) and
  Rewrite with ADI (a fresh generation). Neither action replaces the other.
- A rewrite deliberately asks the writer for a new narrative from the current
  approved editorial guidance and this report's published evidence, and never
  reuses the stored narrative.
- A rewrite is reviewed before it is saved: accept it, edit it before accepting,
  ask for another version, or cancel. Accepted or manually edited wording is
  never replaced without explicit acceptance.
- Accepting writes through the existing single commit path, replacing only
  `payload.design_intent`. Engineering evidence, fingerprints, geometry, product
  selection and previously issued PDFs are untouched, and no recalculation or
  republication occurs.
- Ordinary reopening restores the accepted wording without generating anything.

**Enforced by**

| Concern | Authority |
|---|---|
| Rewrite request (generate-only, never reuse) | `src/components/report/projectReport/useRewriteDesignIntent.js` |
| Rewrite review control | `src/components/report/projectReport/RewriteDesignIntentControl.jsx` |
| Manual edit | `src/components/report/projectReport/useEditDesignIntent.js` |
| One commit path | `base44/shared/reportDesignIntent/commitReportDesignIntent.js` |
| Regression guard | `test/report07e-rewrite-design-intent.test.mjs` |

---

## 7. Regression and change control

- Preserve all previously accepted engineering, ADI, persistence, reporting and
  application functionality.
- Do not reopen accepted engineering decisions without evidence of a genuine
  regression.
- Prefer the smallest effective correction.
- Avoid unnecessary architectural changes.
- Never sacrifice responsiveness, reliability or engineering accuracy for a
  cosmetic improvement.
- Automated regression coverage is added wherever reasonably practical.
- REPORT-07B.4R — a change to typography, to a component's dimensions or to
  spacing is not complete until its pagination and page-fit consequences have
  been verified. Type and box sizes are physical, so a change that looks local
  moves content: the page's own composition estimate, its continuation, and every
  consumer that reserves room for the element (fact rows, card headers, seat
  grids, pill slots, product schedules) are re-measured in the same change, and
  the affected page-fit suites are re-run. A rendered measurement of the affected
  pages is required before the change is accepted; an estimator or a source-only
  check is not sufficient evidence on its own.

**Enforced by**

- `test/permanent-requirements-guard.test.mjs` for the mechanically checkable
  subset of this document.
- The existing suites under `test/` and `src/test/` for everything else.

---

## 8. Single source of drawing and engineering truth

The System Designer is the authoritative source for the physical cinema design.
The published engineering evidence is the authoritative source for the calculated
performance of that design. Every downstream document, report, illustration and
proposal consumes those two authorities, and never becomes a second source of
either.

### Drawing authority

A downstream report reuses the System Designer's existing drawing components,
primitives, artwork and geometry authorities. That covers:

- Room dimensions and proportions.
- Loudspeaker and subwoofer model-specific artwork.
- Actual cabinet dimensions and proportions.
- Physical positions and mounting heights.
- Cabinet rotation, aiming, toe-in and tilt.
- In-ceiling and surface-mounted installation geometry.
- Seating positions, identities and physical ordering.
- Screen, projector and acoustic treatment geometry.

An analytical report illustration may selectively display the relevant elements
and add measurement lines, angular overlays, performance annotations and RP22
results. It never independently recreates, approximates or misrepresents the
underlying physical design.

- A generic placeholder never replaces an available model-specific
  representation.
- Where an already-correct System Designer drawing and a report illustration
  disagree, the downstream report consumer is corrected. The authoritative
  drawing is not.
- The drawing itself is never changed to make a report layout fit.

### Engineering authority

- Every downstream engineering value, RP22 result, ASDR contribution, product
  selection and seat assessment agrees with the authoritative published
  engineering evidence for the corresponding design version (§4).
- No independent report calculation, duplicate scoring method or alternative
  interpretation of an established engineering result is introduced.
- Previously issued documents retain their original engineering revision and
  remain immutable.

### Presentation and export

Composition, typography, annotation placement, drawing scale and export
resolution are the downstream document's own decisions. They never alter the
underlying design or engineering evidence, and they preserve original artwork
quality, approved branding, the printed typography hierarchy (§1) and document
integrity (§6).

### Implementation principle — reuse before recreating

One drawing authority. One cabinet dimension authority. One geometry authority.
One engineering authority. One scoring authority. One typography authority.
Where a suitable authoritative implementation already exists, no parallel
implementation is created.

**Enforced by**

| Concern | Authority |
|---|---|
| Physical design drawings | `src/components/room/FrontElevation.jsx`, `src/components/room/SideElevation.jsx`, `src/components/report/PlanViewDrawing.jsx` (plan capture through `src/components/report/usePlanCapture.js`); report illustrations draw through `src/components/report/drawings/ReportSpeakerMarker.jsx` |
| Cabinet dimensions and model artwork | `src/components/models/speakers/registry.jsx`, `src/components/roomdesigner/utils/getModelDimsM.jsx`, `src/components/utils/subwooferDrawingAuthority.js` |
| Saved geometry (read only) | `src/components/engineering/savedGeometryAuthority.js` |
| Published engineering evidence | `src/components/engineering/engineeringSummaryAuthority.js`, `src/components/engineering/versionedEngineeringAuthority.js`, `src/components/engineering/readPublicationMap.js`, `base44/functions/publishEngineering`, `base44/functions/readPublishedEngineering` |
| Report evidence reads | `src/components/report/reportEvidenceAuthority.js`, `src/components/report/reportParameterEvidence.js` |
| One scoring authority | `src/components/utils/rp22/seatScopeFloorAuthority.js`, `src/components/report/technical/asdrContributionPresentation.js` |
| One typography authority | `src/components/report/typography/reportTypography.js` (§1) |
| Issued-document immutability | `src/components/report/reportSnapshotAuthority.js`, `src/components/library/issuedDocument/` |
| Regression protection | `test/permanent-requirements-guard.test.mjs`, `test/report07-typography-hierarchy.test.mjs`, `test/report06-2-drawing-capture-resolution.test.mjs`, `test/report04-product-justification.test.mjs` |

This section records a standard the application already holds itself to. It is
not a mandate for a refactoring exercise: an existing parallel implementation is
consolidated only as part of a focused change that needs it, never as
speculative refactoring (§7).

---

## 9. Issued-document rendering path verification

A presentation correction is made against the renderer that produces the issued
document, never against the surface where the defect was noticed.

- Before changing code, identify the actual issued-document rendering path for
  the affected page: the component tree the exported PDF is built from, and
  whether that page has its own print renderer separate from its screen
  renderer.
- Never assume that correcting a screen component, a preview component or a
  shared drawing marker corrects the exported document.
- Where separate screen and print renderers exist, both consume the same
  authoritative geometry, artwork, engineering and presentation rules (§8). A
  correction that lands in only one of them is incomplete, however correct it
  looks on screen.
- A shared authority is a fix only when every renderer that draws the page
  actually consumes it. Verify the consumption, not the existence, of the
  authority.
- A page assembled from a captured image of a live application surface is
  covered by the same rule: the geometry and annotation authorities that draw
  that surface are the rendering path for that page.
- Source changes, successful compilation and isolated component tests are
  implementation evidence only. They are never acceptance evidence.
- Acceptance requires verification of the actual exported document, and the
  verified output must be confirmed to come from the intended source revision
  (§6).
- Where a defect recurs, state why the previous correction did not reach the
  issued document before correcting it again (§7).

**Enforced by**

| Concern | Authority |
|---|---|
| Screen and print parity | `src/components/report/client/print/` (the print renderers) and the client components they delegate to |
| Model artwork in the printed pages | `src/components/report/client/print/PrintP5Content.jsx`, `src/components/report/client/ClientP7FrontWides.jsx` — both draw through `src/components/report/drawings/ReportSpeakerMarker.jsx` |
| Plan-page annotation path | `src/components/room/overlays/SpeakerPositionsOverlay.jsx` |
| Issuance and revision identity | `src/components/library/issuedDocument/`, `src/components/report/reportSnapshotAuthority.js` (§6) |
| Regression protection | `test/permanent-requirements-guard.test.mjs` |

---

## 10. Single authoritative RP22 design result and consumer parity

- Every parameter result, and every applicable seat, room or RSP result, is
  resolved once by the existing engineering authority and stated once.
- The shared presentation authority
  (`src/components/utils/rp22/publishedResultPresentation.js`) consumes the
  authoritative design value and delegates every quantisation decision to the
  existing parameter authority (`resolveRp22DesignValue`). It is not a second
  calculation, rounding or grading authority: it never grades, never recomputes
  and never converts a formatted display string back into a number.
- Lower-is-better values round down at each parameter's approved resolution
  (P20 at 3.99 dB is 3 dB, never 4 dB). Higher-is-better ceilings, the half-dB
  P16/P17 resolution, P19's sub-1 dB statement and the absolute-deviation
  treatment are all preserved.
- One frozen engineering publication produces identical resolved results in the
  live application, a saved version, a restored publication and an issued
  document. Conflicting raw and pre-formatted evidence can never change the
  published result.
- P17 is stated from its published loudspeaker coverage assessment. The
  diagnostic seat-versus-RSP response difference never establishes its grade
  and is never quoted as a response-variance figure in dealer or client copy.
- Detailed P17 diagnostics (seat evidence, speaker breakdown, coverage
  calculations, interventions) stay in the internal engineering area, including
  the expanded parameter tooltip.
- Authority: `publishedResultPresentation.js` over `resolveRp22DesignValue.js`,
  guarded by `src/test/report07c3-published-result-authority.test.mjs`.

**Enforced by** the shared presentation authority
(`src/components/utils/rp22/publishedResultPresentation.js`) delegating every
quantisation decision to `src/components/utils/rp22/resolveRp22DesignValue.js`,
and by `src/test/report07c3-published-result-authority.test.mjs` plus the §10 check
in `test/permanent-requirements-guard.test.mjs`.

---

## 11. iPad readiness and touch-first compatibility

IPAD-00. Sound Proof is scheduled for dedicated iPad development and commercial
validation in **January 2027**. Every change from this point forward preserves
that objective. This is a compatibility constraint on new work, not a mandate for
a responsive redesign: nothing established for desktop is changed in its name.

- **One application, one set of authorities.** Device-specific presentation and
  interaction adaptations never establish separate business logic, geometry,
  calculations, published results, product specifications, project data,
  collaboration controls, document generation or access permissions. A project
  created or edited on iPad stays fully compatible with desktop Sound Proof, and
  the reverse.
- **One viewport-height authority.** `--workspace-height` in `src/index.css`,
  stated as `100dvh` behind a `100vh` fallback. `100vh` is never treated as the
  usable visible screen area. No second competing viewport-height authority, and
  no fixed height derived from desktop browser behaviour, is introduced.
- **Responsive to the space given.** No desktop-only fixed dimension where
  responsive sizing is appropriate, no hard-coded resolution assumption, no
  layout requiring an exceptionally wide monitor, no control that becomes
  unreachable as space reduces, and no unnecessary horizontal scrolling.
  Existing responsive and stacked behaviour is preserved.
- **Natural scrolling.** Touch scrolling, access to the complete page and
  recovery of upper information are preserved. Nested scroll containers have a
  clear purpose and never become touch-scroll traps. No scrolling implementation
  depends solely on mouse wheels, desktop scrollbars or trackpad events.
- **Every input method.** Interactive features work with touch, mouse, trackpad,
  Apple Pencil where appropriate and external keyboards; shared pointer-event
  implementations are preferred over mouse-only handlers. Essential information
  and essential actions remain accessible without hover. Primary interactive
  controls aim for roughly 44 CSS pixels of touch target without unnecessarily
  enlarging the desktop interface.
- **One geometric authority for every input method.** The System Designer keeps
  a touch-friendly path for design, speaker and seating selection and movement,
  RSP selection, subwoofer positioning, measurement tools, plan, elevation,
  isometric and 3D views, zoom and pan, divider resizing, independent and linked
  panel scrolling, and ADI controls. Drawing interaction distinguishes deliberate
  editing, drawing navigation and ordinary page scrolling, and native touch
  gestures are never globally suppressed.
- **Forms.** Numeric entry, dropdowns, sliders, dialogues and selection controls
  allow touch use, and future responsive layouts can keep the active field, its
  confirmation control and its validation message reachable while the on-screen
  keyboard is open.
- **Documents are device-independent.** The issued document keeps the same
  content, A4 composition, typography, drawing dimensions, resolution,
  performance results and professional quality whichever device generated it.
  Responsive application styling stays separate from physical print composition,
  and PDF quality is never reduced to suit a smaller screen. Generation, viewing,
  retrieval, sharing and download remain available on iPad.
- **Honest verification.** A desktop browser resized to tablet dimensions is
  useful responsive evidence but is **not** iPadOS Safari acceptance. iPad
  compatibility is never claimed without device-level verification. Unavoidable
  tablet-specific limitations are recorded for the January programme rather than
  silently accepted.

**Enforced by**

| Concern | Authority |
|---|---|
| Viewport-height authority | `src/index.css` (`--workspace-height`, `100dvh` with a `100vh` fallback) |
| Workspace height consumers | `src/components/roomdesigner/ViewModeLayout.jsx`, `src/components/ui/ResizableTwoColumnLayout.jsx` |
| Outer scrolling and workspace height | §5 above; `test/scroll01a-workspace-scrolling.test.mjs` |
| Single engineering authority for every device | §8 and §10 above |
| Issued-document independence from the device | §6 and §9 above |
| Requirement and README recorded | `test/permanent-requirements-guard.test.mjs` ("§11 is recorded and the register stays one application") |
| Known limitations for the January programme | `docs/IPAD_READINESS.md` |

---

## 12. Physical design integrity and intentional editing

HEALTH-20B. The designer's saved physical geometry is authoritative. A physical
loudspeaker, subwoofer, seat or screen position changes only as the result of an
intentional, authorised design operation.

- **Presentation is not geometry.** A drawing transformation is a presentation
  change. Opening a project, restoring a saved design, selecting a speaker,
  clicking or releasing it, hovering, scrolling the application or either
  workspace panel, resizing a panel or the browser, changing drawing scale or
  view, opening controls or Documents & Assets, generating a document, a browser
  focus change, a layout change during rendering and a cancelled interaction
  must never reposition a manually placed loudspeaker.
- **Genuine intent, measured on screen.** A gesture becomes a physical movement
  only after genuine pointer travel, measured in screen space so it behaves
  identically at every zoom level. A stationary pointer produces zero physical
  displacement regardless of viewport or drawing changes, and a transformation
  change during a live gesture is absorbed by re-anchoring the gesture rather
  than applied as movement. Once a drag is established, fine positioning
  precision is retained: no room-distance threshold, no snapping and no rounding
  of a saved coordinate is introduced.
- **Pairing requires a real edit.** Entering a movement handler is not evidence
  of a deliberate movement. Paired symmetry adjustments are never applied for a
  stationary selection, an incidental event, a cancelled gesture, a drawing
  transformation change, or a movement that resolves back to the original valid
  position. Deliberately asymmetric positions are preserved. For genuine
  movement the established pairing rules apply unchanged.
- **Commit only a completed, changed gesture.** A cancelled, interrupted,
  stationary or no-op gesture commits nothing: no replacement geometry, no
  `positionSource` change, no design save, no engineering invalidation and no
  document freshness change. Abandoned drafts are discarded completely, so no
  stale movement state, drag ownership or paired coordinate survives into the
  next interaction or the next project.
- **No downstream suppression.** This requirement is met by correcting the
  interaction authority, never by suppressing the save, engineering or document
  freshness decisions that follow a genuine change. Genuine design changes
  continue through the existing persistence, publication and document integrity
  mechanisms.
- **Evidence.** Behavioural verification drives the real interaction authorities
  with isolated test doubles; a source-string assertion is not acceptance
  evidence for an interaction defect.

**Enforced by**

| Concern | Authority |
|---|---|
| Gesture intent and transformation absorption | `src/components/room/rv/utils/speakerDragIntent.js` |
| Drawing-transformation identity | `readPointerTransformKey` in `src/components/room/rv/utils/rvPointerToRoom.js` |
| Press, movement and commit authorities | `useMouseDownHandler.jsx`, `useRoomCanvasMouseMove.jsx`, `useSpeakerDragUpdate.jsx`, `useMouseUpHandler.jsx` under `src/components/room/rv/hooks/` |
| Cancel versus release | the one end path in `src/components/room/RoomVisualisation.jsx`; `finishPointerDrag` in `rvDragGesture.js` |
| No-op commit rule | `speakerDraftGeometryChanged`, consumed by `commitDraftSpeakerPositions` in `RoomVisualisation.jsx` |
| Engineering identity of a genuine change | §8 and §10 above (published engineering authority) |
| Behavioural regression protection | `test/health20b-physical-design-integrity.test.mjs` |
| Requirement recorded | `test/permanent-requirements-guard.test.mjs` ("§12 is recorded and the interaction authority is one") |

---

### Engineering evidence identity on a new project (HEALTH-21)

- Saved placement evidence is looked up only under a real design version. While a new
  project's version is still being bound, Stage 1 and Stage 2 wait. They never send the
  `free` placeholder to the server, and never calculate or save under it.
- A temporary read or verification failure is never permission to replace saved evidence.
  An uncertain write is checked against saved state before it is attempted again.
- A failure that arrives without an error object is still recorded and alerted, and states
  what kind of value it was. Structured contents are never copied.

Enforced by `useStage1PlacementOptimiser.js`, `useStage2PlacementOptimiser.js` and
`src/components/systemHealth/clientExperienceMonitor.js`. Protected by
`test/health21-persistence-interruption.test.mjs`.

---

### Initial loudspeaker placement (ADI-POS-01B)

A newly installed front wide, side, rear or overhead loudspeaker starts in a
position an experienced cinema designer would be pleased with. This is
initialisation only: it is not an optimiser, and it makes no promise of an
optimum or of installation clearance.

- It acts only on a loudspeaker that becomes installed in that update: absent or
  Not Selected before, carrying a model after. Saved, manually positioned,
  restored, duplicated and shared loudspeakers, and channels already installed
  when others are added, are never candidates, even where a saved coordinate
  matches a former default.
- The position is written in the update that installs the model. No intermediate
  position is drawn, and rerendering, reopening, changing a model, refreshing
  engineering or producing a document never repeats it.
- A chosen position is stored with `positionSource: "initial"`. Automatic passes
  leave it alone exactly as they leave `"user"` alone. It is never recorded as
  the designer's own movement. Existing intentional resets are unchanged.
- For positions that already meet the mirroring rule, keep the start unless another is
  materially better. A gain above the target may not be bought with a lower grade
  elsewhere, and a gain that a 50 mm fitting change would undo is not pursued.
- Order of preference: no confirmed physical conflict; no achieved target lost;
  fewest shortfalls at the RSP and Primary seats; the weakest Primary grade;
  Secondary shortfalls; a mirrored pair; then remaining grades and least movement.
  Grades are never summed or averaged.
- Grades come only from the existing RP22 authorities, called as the live engine
  calls them. No threshold, formula or rounding rule belongs to placement. Level 2
  is the working target because a design stores no whole-system RP22 target.
- Overhead starting positions use the same zones P11 assesses, never fixed room
  fractions. P11 zone membership does not outrank a better overall result.
- A cabinet, not its centre, must clear doors, skylights, projectors and
  restricted custom walls, with vertical separation respected. Where nothing is
  clear the existing start and its existing warning remain. No new warning,
  control, progress indicator or report wording is introduced.
- No bass simulation, provider call, network request or write occurs during the
  search, and front left, centre, right and subwoofer positions are not affected.

Enforced by `applyInitialPlacement.js`, `selectInitialPlacement.js`,
`placementPreference.js`, `placementCandidates.js`, `placementAssessment.js`,
`placementFeasibility.js`, `positionProvenance.js` and `useInitialPlacement.js` in
`src/components/room/placement/`. Protected by
`test/adi-pos01b-initial-placement.test.mjs`. Evidence: `docs/ADI_POS_01B_COMPLETION.md`.

## 13. Commercial editorial standard for client documents

REPORT-07D.2 / 07D.2R. Client-facing commercial copy is its own authority, kept
separate from the engineering assessment and from internal diagnostics. Three
registers serve three different readers, and copy never crosses between them.

- **Commercial introduction.** The Technical Report's Design Intent, the ADI
  Design Highlights pillar commentary and the System & Products introduction
  explain the cinema experience and the value of the specified Artcoustic system.
  They are selected from the design's own published evidence.
- **Technical assessment.** RP22 parameter pages, results, grades and the
  compliance record stay complete, accurate, impartial and transparent.
- **Internal engineering diagnostics.** P17 seat evidence, limiting-speaker
  analysis, coverage calculations, interventions and version comparisons remain
  in the explicitly accessed internal engineering area and never enter client
  copy.

Rules that follow.

- **Pre-authored observations, not assembled clauses.** Each pillar commentary is
  a complete, pre-authored paragraph. Runtime work is limited to selecting which
  paragraph the design's published results support and substituting a verified
  configuration fact (the stated subwoofer quantity, the number of seating rows
  actually assessed). No sentence is joined at runtime.
- **One subject per pillar.** Spatial Resolution explains positioning, movement
  and immersion; Dynamic Range explains scale, contrast and impact; Timbre
  Matching explains naturalness and consistency. No pillar borrows another's
  subject.
- **Evidence decides, and the strongest result leads.** A paragraph is eligible
  only where the published results support it, and the paragraph describing the
  design's leading result is preferred. Channel count alone is never presented as
  proof of precision.
- **Modest is described, never announced.** A design with modest results is
  described by what it genuinely contributes. A pillar with no qualifying result
  carries no commercial commentary at all rather than a sentence announcing the
  lack. No routine limitation, no artificial balancing of positives with
  negatives, and no parameter code, level, weight, score or measurement appears
  in client copy. A genuine material shortfall against a requirement the client
  has already agreed is still disclosed plainly.
- **No invented facts.** Product characteristics, room features, installation
  details, client preferences and performance claims are never invented. A
  format is named only when the design evidence establishes it. A front/rear
  subwoofer statement requires the schedule's own front and rear deployment, never
  subwoofer quantity alone.
- **The Client Proposal is protected.** The proposal keeps its own sales
  authority, narrative priority and section guidance. The report's commercial
  authority must never be composed into the proposal, and proposal behaviour is
  verified unchanged whenever report editorial work is done.
- **Editorial revision is not engineering revision.** A deliberate regeneration
  uses the current authority even when the engineering fingerprint is unchanged.
  An editorial revision never alters an engineering fingerprint, never modifies an
  existing or issued document or its stored narrative, and adds no generation
  stage. Authorised dealer-edited copy is preserved and distinguished from
  automatically generated copy.

**Enforced by**

| Concern | Authority |
|---|---|
| Pillar paragraph library and selection | `src/components/report/projectReport/adiPillarCommentary.js` |
| Pillar evidence selection | `src/components/report/projectReport/adiPillarHighlights.js` |
| System & Products introduction | `src/components/report/projectReport/systemProductsIntroduction.js` |
| Report commercial authority | `base44/shared/reportCommercialWritingAuthority.js` |
| Writing authority composition | `base44/shared/soundProofWritingAuthority.js` |
| Design Intent brief | `base44/shared/reportDesignIntent/designIntentBrief.js` |
| Behavioural regression protection | `src/test/report07d2-commercial-editorial.test.mjs`, `test/design-intent-writing-contract.test.mjs`, `test/proposal-writer-12-acceptance.test.mjs` |
| Requirement recorded | `test/permanent-requirements-guard.test.mjs` |
| Approved library for editorial review | `docs/REPORT_07D_2R_EDITORIAL_LIBRARY.md` |

---

## 14. ADI Language: the shared editorial authority

**ADI-INT-01.** Retain the accepted British English original. Resolve document preferences individually from project, user, account and parent distributor, in that order, falling back to en-GB. Pricing territory and engineering units remain independent. Translation records must stay bound to the accepted master revision and language. Editing a preference cannot reissue a document. Enforced by adiLanguageIdentity.js, international/policy.js, international/archive.js and test/adi-int01.test.mjs.

**ADI-INT-01.1.** Customer-facing language is described as **English**; British English and `en-GB` remain the internal master writing language and canonical locale, and no language in which ADI writes its master narrative changes. Internal locale codes are not shown beside ordinary language selections: a regional variant names its region only where another variant of the same language is offered, so English (United States), French (Canada) and Portuguese (Brazil) stay distinguished while an ordinary choice reads simply as its language. Technical BCP 47 code entry remains available in the existing additional-language control. Application administration and local pricing requests are addressed to **Sound Proof**; **Artcoustic** remains the manufacturer and product identity, including Powered by Artcoustic Design Intelligence (ADI), and manufacturer, product and technical references are never globally renamed. Measurement availability is territory-controlled and independent of the selected application or document language; all geometry and engineering calculations remain metric, and no operational Imperial preference is offered until imperial input and conversion are implemented and verified. Reserved wording for the ADI-INT-01B and ADI-INT-01C local pricing request: "Request local prices", "Send to Sound Proof", "Your request has been sent to Sound Proof.", "Sound Proof will contact you when your local price list is available." Enforced by src/components/i18n/languageLabels.js, src/pages/Language.jsx and test/adi-int01-1-presentation.test.mjs; recorded in docs/ADI_INT_01_INTERNATIONAL.md.

**ADI-INT-01.2.** Language & Region distinguishes the signed-in user's own defaults from the document languages of one named project, labelled **My defaults** and **Project settings**. The selected project is identified by name, client and reference in the page header, states that its settings apply to all design versions, and is changed through a searchable selector built on the same authorised project catalogue as the Project Library. A document language is either inherited, where the control reveals the effective language it inherits, or an explicit project override, and Restore defaults removes only the selected project's overrides as a pending edit. A save is bound to the exact identity it was made for, and a delayed response for one project can never populate another. Project selection here is a settings context only: it never changes the project open in System Designer, its active design version, its engineering state, its collaboration ownership or any design content, and an unsaved edit is never discarded silently. Enforced by src/pages/Language.jsx, src/components/i18n/, src/components/projects/projectCatalogue.js and test/adi-int02-language-scope.test.mjs.

**ADI-INT-01A.** Metric is the worldwide default and the sole geometry and engineering authority. Imperial is a presentation and input system available only to territories authorised by the central territory measurement policy, independently of the selected application or document language, and never offered to a European territory including the UK and Ireland. Metric remains mm, cm and m as already approved.

**ADI-INT-01A Amendment 1 — whole-millimetre input authority.** A user-entered physical dimension is converted with the exact constants (1 inch = 25.4 mm, 1 foot = 304.8 mm), converted completely, and rounded once to the nearest whole millimetre, with exact halves rounded away from zero; feet, inches and fractional parts are never rounded independently. Metres remain the canonical engineering unit, so 6248 mm is stored as 6.248 m and no storage migration is performed. Imperial presentation uses feet, inches and eighth-inch fractions, reduced and carried correctly, and never a sixteenth by default; finer fractional input, including sixteenths, is still accepted. Metric dimensions in millimetres are displayed as whole millimetres only. Dual presentation is whole-millimetre metric followed by the imperial equivalent, both derived from the same authoritative metric geometry.

The rule is permanent and protective: switching display units, focusing, leaving, tabbing through, re-typing the displayed reading, changing preferences, re-rendering or reopening a project never rewrites an underlying dimension. A value that displays identically is not a dimensional edit, so repeated switching produces zero cumulative drift and existing higher-precision engineering values are preserved exactly. The whole-millimetre rule applies at the input boundary only: it introduces no rounding into acoustic path lengths, propagation, bass simulation, image-source, reflection, frequency response, delay, EQ, phase, speaker angles, trigonometric work, calculated coordinates or acoustic centres, seating geometry, ADI optimisation, RP22 calculations, engineering intermediates, manufacturer specifications or drawing geometry. A display or preference change never alters geometry, changes an engineering fingerprint, triggers recalculation, invalidates Performance Current, forces a save, changes RP22 results, alters a saved version or modifies an issued document. Enforced by src/components/utils/imperialMeasurement.js, src/components/utils/measurementUnits.js, src/components/units/LengthField.jsx, src/components/ui/StepperInput.jsx, base44/shared/international/territoryMeasurement.js and test/adi-int01a-amendment1-whole-mm.test.mjs; recorded in docs/ADI_INT_01_INTERNATIONAL.md.


ADI-LANG-01. `base44/shared/adiLanguage/` is the single shared editorial authority
for all intelligent customer-facing ADI text: the Client Proposal, the Technical
Report and any future approved ADI communication. It governs vocabulary, tone,
personality, phrasing and editorial judgement. `docs/ADI_LANGUAGE.md` is its
permanent human-readable reference.

- **Three authorities stay distinct.** ADI Engineering Evidence establishes what is
  true. ADI Commercial Intelligence selects which eligible observations are worth
  communicating, and remains REPORT-07D.3's eligibility rules and PROPOSAL-05's
  strength selection. ADI Language governs how those observations are expressed. A
  language rule can never widen what may be claimed; where a language rule and an
  evidence rule disagree, the evidence rule wins.
- **One identity, selected guidance, no growth in the prompt.** Every writing task
  receives the full editorial identity and the example rule. The subjects that
  apply to the document and to the sections the writer was given, and the approved
  lessons that match them, are selected deterministically within a character
  budget. The budget is the ceiling, not the catalogue: a larger library does not
  produce a larger prompt.
- **Examples teach judgement, never sentences.** An approved lesson records a
  weaker passage, a preferred direction and the reason the preferred direction is
  better. No lesson is ever a template, and two cinemas must never read as the same
  cinema with different numbers.
- **Only approved lessons are selectable.** `rejected`, `proposed` and `superseded`
  lessons are retained for recognition and regression but can never reach a writer.
  Deterministic Technical Report paragraphs are never promoted to approved examples:
  several were explicitly rejected. The REPORT-07D.3 eligibility work remains valid
  independently of the quality of any paragraph.
- **Editorial revision is not engineering revision.** ADI Language is composed into
  the prompt and never into the writer input, so an editorial revision cannot alter
  an evidence or input fingerprint, invalidate an issued document, modify a stored
  narrative or replace dealer-approved copy. A deliberate regeneration still uses
  the latest approved editorial revision. No provider call and no generation stage
  is added.
- **No project context enters the shared authority.** A dealer edit, a customer
  requirement or a one-off correction stays with that project. Only a deliberately
  authorised and generalised lesson enters the catalogue.
- **"Add this to ADI Language" is a permanent development instruction.** It means:
  capture the observation, identify the preferred direction, extract the
  transferable principle, establish its scope and evidence conditions, check it
  against existing guidance, approve it, add it centrally with a revision entry, and
  add regression protection where the behaviour is testable. The lesson is then
  available to both documents without editing either document's instructions.
- **Permanent factual rules stay factual.** Projection screen sizes are WIDTH, the
  published engineering evidence owns every value, and every eligibility, scope,
  product, privacy and validation rule stays where it is.

### Project-aware selection and the permanent principles (ADI-LANGUAGE-01B)

- **Universal principles are always available.** The editorial identity, the example
  rule and the permanent editorial principles are sent with every writing task. They
  never compete for one of the three conditional specialist lesson positions, and no
  permanent lesson may ever be returned as a conditional selection.
- **Conditional guidance responds to the cinema.** Selection reads a compact,
  allow-listed, read-only summary of verified facts the writer already holds: seating,
  subwoofer deployment, channel and product configuration, screen and room, published
  results, and recorded customer or dealer priorities. Two designs requesting
  identical sections must be able to receive different guidance.
- **Only a stated fact can exclude guidance.** Relevance is tri-state. An absent fact
  excludes nothing, so an unknown project receives the full eligible set.
- **Relevance is not a second engineering authority.** The summary calculates nothing,
  grades nothing, rounds nothing and mints no claim. It reads published values as
  published, and it never alters a published result, an eligibility rule or a
  fingerprint.
- **Selection is deterministic and fair.** Order depends on the document, the
  sections, the verified facts, a declared editorial weight and a stable hash of the
  lesson's own id, never on catalogue position or a clock. A candidate that does not
  fit the budget is skipped so a later suitable one can still be sent.
- **Array technology is claimed only for confirmed array models.** Exactly seven
  current models are arrays, confirmed by the manufacturer and the product owner: the
  EVOLVE 4-2, EVOLVE 6-3 and EVOLVE 8-4, and the Spitfire Q 4-3, Q 6-3, Q 4-5 and
  Q 8-5. Every other model is non-array. (ADI-WRITER-03B.2 separately approves narrow
  directional driver array wording for two overheads.) The fact is recorded once, as the `array` flag
  in the shared product catalogue, and every editorial consumer reads it from there. A
  model recorded in the frozen schedule is resolved to a catalogue product through the
  catalogue's own matcher, which accepts its spelling, case and spacing variants; an
  unresolvable name is non-array. Nothing is inferred from a family, a naming pattern,
  a driver count, a cabinet size or an appearance, and a product added later is
  non-array until the manufacturer confirms it. No lesson may require an array, so no
  array claim can be manufactured for another loudspeaker, and array and non-array
  specifications receive identical, equally positive guidance. In a mixed system only
  the confirmed models are recorded as arrays. The classification changes no acoustic,
  directivity, SPL, RP22, ASDR, recommendation, fingerprint or published evidence.
- **Customer wording never becomes a fact or an instruction.** A recorded priority is
  reduced to booleans inside the relevance module. No customer sentence, product,
  figure or level may enter a prompt, and no priority may authorise a claim.
- **No growth in the provider call.** Project-aware selection adds no provider call, no
  generation stage, no output section and no writer input field. Measured across both
  documents, it changes which guidance is sent, not materially how much.
- **A spent allowance is never sold as spare output.** REPORT-08E. One universal factual
  protection is carried by every writing request: the difference between a published
  output target and the predicted post-equalisation capability is never described as
  unused playback headroom, spare capacity or a numerical equalisation allowance. It
  forbids a reading of a published pair of figures and never asks a writer to discuss
  subwoofers or equalisation. The positive explanation stays conditional, in ADI-LANG-030
  and ADI Knowledge K-A07-05, and is offered only where the Parameter 14 assessment
  published both the selected target and the post-equalisation capability. A design that
  owns a subwoofer but published no such pair receives neither, and no lesson, prompt or
  provider-call budget may be raised to make it fit. A conditional lesson is never
  promoted into the permanent block merely because it failed to win a selection position.
- **Guidance gated on evidence strength is not left silent.** ADI-LANG-012. Meeting the
  evidence classification of this project's own published results — a notable strength,
  and never a modest reading — counts as one verified characteristic in lesson
  selection, worth exactly what one characteristic already was. Where that lesson and a
  broader lesson on the same subject would both be sent, the broader one steps back and
  remains available as a substitute, so the position is paid for by redundancy rather
  than taken from a different question. It is a score and never a guarantee: the lesson
  still earns its place against the rest of the catalogue, only a positively stated
  classification counts, and no ceiling, character budget, declared weight, relevance
  signal, eligibility rule, engineering calculation, fingerprint or writer input
  changed. Recorded as preparatory to the wider ADI-KNOW-03 workstream, which has since
  completed (see §15); it approved no further knowledge and activated no Education
  Library content.
- **A lesson is an internal teaching note, never copy.** The catalogue exists to teach a
  judgement, so none of its wording is customer-facing. The weaker passage, the preferred
  direction and the stated principle are read for the judgement they demonstrate, and the
  rule sent with every lesson says so: no example sentence, structure or specific detail
  is reproduced, and a lesson's stated principle is a thing to look for rather than a
  sentence to place in the document. A maxim of the kind used to explain a subject to a
  writer — a considered cinema being one whose parts were thought about together is the
  clearest case — is teaching language and must never become stock customer copy. The
  principle influences the writing through the judgement it describes, and no lesson,
  subject or principle is ever reused verbatim. Covered by
  `test/adi-lang01-language-authority.test.mjs`.

**Enforced by**

| Concern | Authority |
|---|---|
| Editorial identity and authority version | `base44/shared/adiLanguage/adiLanguageIdentity.js` |
| Sixteen editorial subjects | `base44/shared/adiLanguage/adiLanguageSubjects.js` |
| Lesson catalogue, status, revision and declared weight | `base44/shared/adiLanguage/adiLanguageLessons.js` |
| Deterministic budgeted, project-aware selection | `base44/shared/adiLanguage/selectAdiLanguageGuidance.js` |
| Verified relevance summary and approved array list | `base44/shared/adiLanguage/projectRelevance.js` |
| Prompt connection, both writers | `base44/shared/proposalWriter/writerPromptBuilder.js` |
| Behavioural regression protection | `test/adi-lang01-language-authority.test.mjs`, `test/adi-lang01b-project-aware-selection.test.mjs`, `test/adi-lang01b-customer-brief-influence.test.mjs`, `test/adi-lang01b-product-and-evidence-relevance.test.mjs`, `test/report08e-equalisation-allowance.test.mjs`, `test/adi-know-03-exceptional-coverage.test.mjs` |
| Requirement recorded | `test/permanent-requirements-guard.test.mjs` |
| Permanent reference | `docs/ADI_LANGUAGE.md` |

---

## 15. ADI Knowledge: specialist understanding, never authority

ADI-KNOW-01. `docs/ADI_KNOWLEDGE.md` is the cumulative master reference for the
specialist understanding behind a design decision: cinema design principles,
Artcoustic technology, product knowledge and experienced designer judgement. The reference itself stays outside runtime.

- **Four authorities stay separate.** Engineering evidence establishes truth,
  Commercial Intelligence selects what deserves emphasis, ADI Language governs
  expression, and ADI Knowledge explains why a decision matters. Knowledge never
  calculates, grades, selects or claims.
- **Classification is explicit.** Every record is K1 general principle, K2
  manufacturer philosophy, K3 product characteristic, K4 conditional application or
  K5 project-specific performance, and unsupported or superseded material is held in
  a withheld state and is never selectable.
- **General knowledge needs no measurement; it never establishes one.** An approved
  principle may be explained without project data. It can never become a result for
  this room, and a model-specific statement needs model-specific evidence from the
  existing product and engineering authorities.
- **No second authority is created.** The product catalogue remains the only product
  identity and array classification, the Speaker Data Library remains the only
  specification authority, and no product database is reproduced.
- **Writer integration.** Only reviewed explanations from adiKnowledge.js may reach Proposal and Report Design Intent. Preserve claim grounding, subject limits and input identities. No runtime source retrieval or new calls. Covered by test/adi-knowledge-writers.test.mjs.
- **Knowledge about a condition is offered only where that condition is stated.** REPORT-08E. A record that explains an assessment allowance is gated on the assessment itself: K-A07-05 is offered only where the Parameter 14 evidence published both the selected target and the post-equalisation capability, and never merely because a design owns a subwoofer. Knowledge records carry the positive understanding (why the capability is specified as it is), while the prohibition on misreading it lives in the ADI Language permanent principles, so the explanation and the protection reach a writer independently. A record being documented is never the same as being executable, and a fixture must show it reaching the assembled prompt before the principle is treated as active.
- **ADI-KNOW-03 is complete; the activation is finite and reconciled.** Fifty-five
  reviewed records are executable. Every remaining documented record is inactive for a
  recorded reason, and no approved, fact-gated, non-duplicate record is left inactive.
  An activation that leaves a record unclassified is a regression defect, and so is a
  record made executable without a test showing it reaching an assembled prompt.
  Covered by `test/adi-know-03-activation.test.mjs`, which reconciles the catalogue
  against the master reference record by record.
- **The two commercial documents share one interpretation and lead differently.** Each
  of the sixteen subjects is classified report-led, proposal-led or shared, applied as a
  ranking bonus inside the existing budgets. The classification may reorder subjects the
  design already qualifies and may never qualify one on its own. Neither document
  depends on the other having been generated, approved or kept, neither suppresses
  information because the other would cover it, and neither is regenerated or
  invalidated by the other. A change to the customer brief changes the emphasis and
  never the cinema.
- **The emphasis changes what is led with, never the evidence.** The commercial plan
  states no figure, no claim identifier and no result. It adds no provider request, no
  generation stage, no output section and no stored field, and the editorial block stays
  a small, measured fraction of the assembled prompt. ADI-LANG-012 remains awarded on
  the same terms and the ADI-LANG-012 selection correction remains in force.
- **Manufacturer material is not engineering evidence.** Published manufacturer
  claims are qualified or withheld in the reference's claim register, and no acoustic
  correction, threshold or performance value is derived from an illustration.
- **Maintenance.** "Add this to ADI Knowledge" means classify, cite the source, check
  against existing records, consolidate rather than duplicate, state conditions and
  exclusions, and approve explicitly. A dealer or customer preference stays with its
  project unless separately approved and generalised.

**Enforced by**

| Concern | Authority |
|---|---|
| Master reference and record classification | `docs/ADI_KNOWLEDGE.md` |
| Source inventory and per-publication notes | `docs/adi/ADI_KNOWLEDGE_SOURCE_REVIEW.md`, `docs/adi/knowledge-review/` |
| Product identity and the seven array models | `base44/shared/proposalProductCatalogue.js` |
| Product specifications | Speaker Data Library (`SpeakerProduct`, `SpeakerSpecification`) |
| Editorial expression | `base44/shared/adiLanguage/`, `docs/ADI_LANGUAGE.md` |
| Executable catalogue and deterministic selection | `base44/shared/adiLanguage/adiKnowledge.js`, `base44/shared/adiLanguage/projectRelevance.js` |
| Behavioural regression protection | `test/adi-knowledge-writers.test.mjs`, `test/report08e-equalisation-allowance.test.mjs` |
| Catalogue reconciliation and activation | `test/adi-know-03-activation.test.mjs`, `docs/ADI_KNOWLEDGE.md` §12A |
| Document emphasis between the two commercial documents | `base44/shared/adiLanguage/commercialSubjects.js`, `base44/shared/adiLanguage/selectAdiLanguageGuidance.js`, `test/adi-know-03-activation.test.mjs` |
| Requirement recorded | `test/permanent-requirements-guard.test.mjs` |

---

## 16. Report capture and issued-document storage integrity

REPORT-08A. These requirements govern how the report's drawing sheets are
rasterised and how a captured document reaches private storage and the Project
Library. They constrain capture and storage only: they change no engineering
value, no published result, no geometry and no document content.

### 16.1 Outermost rasterisation, nested artwork preserved

A drawing sheet is rasterised from its outermost drawing only. Everything drawn
inside that outer drawing — nested `<svg>`, embedded `<image>` artwork, `<defs>`
and `<clipPath>` definitions, transforms and stroke widths — must survive inside
the raster, because the outer drawing already contains it.

- Rasterising nested artwork a second time is prohibited: it duplicates work and
  can redraw artwork at the wrong scale inside an already-scaled parent.
- When the outermost raster fails, the nested drawings are the fallback, and the
  sheet is never left blank.
- When every raster fails, the original vector sheet is captured untouched. A
  failed raster is never presented as a degraded drawing.
- Capture resolution, the exact layout box and the printed size of every
  annotation, dimension and RP22 pill are unchanged. Rasterisation must not
  become a second, independent drawing system.

### 16.2 Responsive browser yielding

Capture yields to the browser on a time budget rather than after a fixed number
of elements, so a sheet with many small elements cannot monopolise the main
thread.

- The yield is measured against elapsed time since the last yield.
- A non-painting tab does not wait for a frame that will not arrive.
- A frame and a timeout may race; exactly one resume follows, never two.

### 16.3 Endpoint-specific storage failure diagnostics

Every storage failure names the request that actually threw: the private upload,
the upload receipt reconciliation, the stored-PDF verification, the Library asset
lookup, or the Library record write. A failure carries the operation, endpoint,
HTTP status, sanitised backend error, correlation and export identities, receipt
states, whether a PDF is still held, and the build identities.

- HTTP 409 and a missing upload acknowledgement are ambiguous outcomes, never
  evidence of a failed upload, and are reported as uncertain rather than failed.
- Receipt, recovery and duplicate-prevention facts travel with the diagnostic.
- No credential, token, signed URL, PDF content or unnecessary customer data is
  ever recorded.

### 16.4 Same-operation recovery and duplicate prevention

A retry reuses the captured PDF and the original operation identity. It
reconciles the upload receipt and the Library record before writing anything.

- An upload whose acknowledgement was lost is recovered from its receipt; a
  second copy of the PDF is never uploaded for the same attempt.
- A Library row that already exists is reconciled, never duplicated.
- Two rows for one document stop the storage attempt instead of choosing one.
- Genuine conflict and permission failures are preserved, not retried away.

### 16.5 Document quality and engineering integrity

These requirements never justify reduced document quality. Full A4 composition,
typography, drawings, engineering evidence, page-fit and integrity guards,
private storage and iPad readiness are preserved exactly.

Capture and storage must not add an engineering calculation, a provider call, an
additional capture pass, a resolution change or a report-generation pass, and
must not publish engineering, alter a live project or modify an issued document.

**Enforced by**

| Concern | Authority |
|---|---|
| Outermost rasterisation and nested preservation | `src/components/library/drawingCaptureRaster.js` |
| Raster slice cloning and page preparation | `src/components/library/preparedReportRaster.js` |
| Capture resolution policy | `src/components/library/reportCaptureResolution.js` |
| Responsive yielding | `src/components/library/browserYield.js` |
| Storage failure stages, reasons and evidence | `src/components/library/issuedDocument/exportStorageFailure.js` |
| Storage failure logging | `src/components/library/issuedDocument/exportStorageDiagnosticLog.js` |
| Upload, verification and row durability | `src/components/library/issuedDocument/issuedExportDurability.js` |
| System Health forwarding | `src/components/systemHealth/reportDocumentFailure.js`, `base44/shared/systemHealth/documentFailureReport.js` |
| Requirements recorded | `test/report08a-drawing-capture.test.mjs`, `test/report08a-browser-yield.test.mjs`, `test/report08a-storage-diagnostics.test.mjs` |

---

## 17. Guardian: continuous read-only monitoring (GUARDIAN-02)

- **Level 1 and read-only.** Scheduled monitoring reads incident evidence and writes only
  its own assessments and monitoring state. It receives a fixed list of methods, never the
  database client, so nothing else can be reached. It never closes, changes or deletes an
  incident, retries dealer work, or sends an email.
- **Independent alerts.** Incident recording and dealer-impact emails never depend on
  Guardian. They continue unchanged when Guardian is paused, broken or absent.
- **Pause.** Pausing stops all new assessments, including part-way through a run. Waiting
  incidents are assessed after an administrator resumes. Monitoring never resumes itself.
- **Bounded and interruption-safe.** Runs are every 15 minutes, at most 50 occurrences
  each, in order from a stored position. The first run looks back 24 hours. An assessment is
  written before the position moves, and an assessed occurrence is never assessed again. A
  failed assessment is kept, linked and retried, up to three attempts.
- **No routine AI.** The deterministic rules are used alone. The AI second opinion stays
  administrator-initiated, and its hourly limit covers all requests together.
- **Repeats need a real match.** A shared HTTP status or generic message never joins two
  failures. A lost connection or an unresponsive device at two dealers is never called a
  common fault. A record too general to compare says so.
- **Recovery needs evidence.** Recovery is stated only from a recorded recovery or a later
  completed operation on the same design. Otherwise it is not established.
- **Guardian is watched by something else.** The System Health Watchdog reports three missed
  or three failed runs, once in 24 hours. Guardian never assesses its own incidents.
- **Identity stays with the incident.** Dealer and project names are read from the original
  occurrence for display and never copied into Guardian's history.
- **Rate limits.** The browser alone decides whether a failed request is reported. A verified
  rate limit is waited out and is not reported as a failure.

**Enforced by**

| Concern | Authority |
|---|---|
| Monitoring run, position and retries | `base44/shared/guardian/monitor.js` |
| Permitted reads and writes | `base44/shared/guardian/monitorStore.js` |
| Pause and authority level | `evaluateMonitorRun` in `base44/shared/guardian/oversight.js` |
| Impact, recurrence and recovery | `base44/shared/guardian/patterns.js` |
| Administrator summary | `base44/shared/guardian/briefing.js` |
| Independent stall detection | `base44/shared/systemHealth/guardianWatch.js`, called by `runSystemHealthWatchdog` |
| Schedule | `base44/workflows/Guardian Monitoring.jsonc` |
| Regression protection | `test/guardian02-monitoring.test.mjs`, `test/guardian01a-oversight.test.mjs` |

---

## 18. Regional measurement acceptance (ADI-INT-01A.2)

The verified account territory controls measurement. India permits either
system, configured US accounts default to imperial and Europe stays metric.
The measurement system follows the authorised preference, separately from
document languages. A project keeps its metric sub-unit. British English
(en-GB) is the master. Keep conventional screen inches and product names.

Use the shared length controls for physical edits. Convert a committed imperial
entry once to the nearest whole millimetre. An untouched displayed reading
never replaces saved geometry. Preserve engineering precision and fingerprints
through unit switches, new sessions, duplication and reopening. Unit-only
changes must never trigger optimisation, repositioning or recalculation.
See test/adi-int01a2-regional-acceptance.test.mjs and
test/adi-int01a2-engineering-protection.test.mjs.

### Completing a pending room

On the Room dimensions needed screen a valid final field must enable Save and
open design while it still has focus. A first click must save the current
three valid dimensions once. No prior blur or second click is required.
An empty, zero or unreadable field cannot enable a save. Drafts stay local
until explicit save, using the length field's own metric conversion and
unchanged-reading protection. Regression: test/room-dimensions-first-save.test.mjs.

**Enforced by** `base44/shared/international/territoryMeasurement.js`,
`base44/shared/international/policy.js`, `measurementPreferenceStore.js`,
`measurementUnits.js`, `LengthField.jsx` and `RoomDimensionsRequired.jsx`.

---

## 19. International pricing (ADI-INT-01B)

- One global catalogue. A price list prices existing products by SKU and never creates,
  renames or changes one. A distributor's own names are reviewed mappings, never guesses.
- United Kingdom prices are the Product Master's and are unchanged.
- The server decides the list from the verified account and its distributor. A dealer never
  receives another distributor's prices, UK prices in place of missing ones, or a zero.
- Currency, retail basis and tax are stated on every list. Amounts are never converted.
- An approved version is never edited. A correction is a new version. New lists stay hidden
  from dealers until an administrator switches the territory on.
- Prices never influence engineering results or recommendations.

**Enforced by** `base44/shared/pricing/`, `managePriceLists`, `getAuthorizedProductMaster`
and `test/adi-int01b-price-lists.test.mjs`.

---

## 20. Local pricing requests (ADI-INT-01C)

- A request collects information only. It never creates or renames a product, maps a name,
  sets or activates a price, or changes a specification, currency, credit or entitlement.
- The server stamps the account from the verified session. The typed company name is
  descriptive and grants no access. Dealers cannot list or open requests or attachments.
- Attachments are optional XLSX, CSV or PDF files of up to 10 MB, stored privately. They are
  never interpreted, imported or run, and only a master administrator can open one.
- The request is saved before any email is attempted and stays saved if the email fails. The
  same open request is recorded once.
- Currency starts as the territory's own and stays editable.
- Exact wording: "Request local prices", "Send to Sound Proof", "Your request has been sent
  to Sound Proof." and "Sound Proof will contact you when your local price list is
  available." Requests are never addressed to Artcoustic.

**Enforced by** `base44/shared/localPricing/`, `localPricingRequest`, the
`LocalPricingRequest` access rules and `test/adi-int01c-local-pricing.test.mjs`.

---

## 21. Document translation (ADI-INT-02)

- Only the Technical Report and the Client Proposal are translated. The application stays in
  English. The accepted `en-GB` document is never written, re-approved or re-issued by a
  translation, and is stored beside every revision made from it.
- The server reads the accepted English itself, through the existing access, acceptance and
  approval authorities, and refuses page text that does not carry it. A translation is bound
  to the exact English on the page. Any change to it makes the approval stale.
- Every printed passage is covered: narrative, headings, labels, lists, table text and
  drawing captions. Words inside pictures stay in English, and the designer is told so.
- Figures, units, prices, RP22 levels and parameters, products, codes and names must appear
  exactly as in the English. Decimal points are not localised. Quantities in words, approved
  terms, completeness and formatting are checked, then an editorial check looks for omitted,
  invented or altered meaning. A check that did not run is never a pass.
- Terminology must be approved by a master administrator before a language can be used.
  Suggested terms are never used until approved. Changing terms re-opens approvals.
- Drafts, edits, approvals and terminology are append-only. A save against an older revision
  is refused. Approval is always a person's explicit act.
- Translated pages use the document's own components, compositor, continuation composer and
  capture. Nothing is shrunk, stretched, clipped or withheld to fit: a translation that does
  not fit is refused by name. A language is offered only when the embedded document font
  holds its characters, and that font is loaded before capture.
- A translated PDF is its own document type and names its approved revision, never the
  proposal or report, so it can never mark an English original as issued.
- Projects shared for editing are not translated.

**Enforced by** `base44/shared/international/documentTranslation/`, `archive.js`,
`documentTranslation`, `src/components/documentTranslation/`, the `AdiTranslationRevision`
access rules and `test/adi-int02-document-translation.test.mjs`. The page and PDF proof is
`test/translated-pdf-proof/`. Checkpoint: `docs/ADI_INT_02_CHECKPOINT.md`.

---

## Working rules that follow from the above

1. Change the smallest thing that removes the defect.
2. When a printed size, measure or ratio changes, update the estimator that
   models it in the same change.
3. A visual correction is not accepted until it is seen in the exported
   document, not only in the preview.
4. Report what was actually verified and what was not. Missing acceptance
   evidence is stated as missing, never implied to be present.

**REPORT-08C.1 — Elevation preparation.** In the disposable Technical Report capture, prepare front, left and right elevations once before generic cloning. A completed image replaces its SVG in the same box. Never expand its internal styles or rasterise its artwork again during generic capture. Preserve artwork, annotations, fonts, geometry, clipping, stroke weights and the shared 3× resolution and pixel safety limits. On preparation failure retain the original drawing for the established capture path. Restrict reuse to compatible retry snapshots and release on completion. System Health must include preparation in total elapsed time through storage and report per-sheet timings separately from SVG copy, drawing raster and observed foreground gaps. Verify actual PDF fidelity and responsiveness in Safari before visual or performance sign-off. Enforced by elevationDrawingAssets.js, compositionCapture.js, reportRetry.js and test/report08c-elevations.test.mjs.

**REPORT-09B — Original artwork in issued drawings.** Issued engineering drawings must preserve the approved application drawing's physical geometry, original manufacturer artwork identity and available publication detail. Original high-resolution artwork must not be unnecessarily reduced to the final generic report page pixel footprint where an approved higher-fidelity publication path is available. Prepared drawing optimisations must not silently compromise the legibility or enlargement quality of engineering illustrations.

- Front, left and right elevation sheets are issued as a base drawing, the original artwork, then the drawing's foreground. Each distinct artwork is one PDF image at its native pixel size, shared by every placement.
- Placement, rotation, crop and clipping are read from the rendered drawing's own transforms. No size, position or model table may exist in the PDF code. The drawing's own artwork filter is applied unchanged; no sharpening, contrast or stroke treatment is added.
- Measure the exact markup that is rasterised, isolated from report print rules. Those rules resize nested SVGs in the capture page but not in the raster, so live-page measurements misplace artwork.
- Report print rules must never undo the approved crop. A print-wide `overflow: visible` previously exposed the source file's page frame around every cabinet in issued sheets; the elevation sheets restore the nested drawing's clipping in ReportPrintStyles.jsx.
- Artwork leaves the base drawing only after its replacement, clipping and stacking order are established. Anything else stays in the complete drawing with a recorded reason. If embedding fails, the affected sheets are prepared again complete. A cabinet is never missing, duplicated or covered with a white patch.
- Prepared drawings carry the publication version in their identity, so flattened evidence is never reused for a hybrid sheet. Reuse stays within the same export and is released on completion.
- Enlarged quality and normal-size legibility are separate acceptance decisions. Changing line weight or contrast needs its own approval.

Enforced by elevationArtworkPlan.js, artworkFilterPixels.js, elevationArtworkPublication.js, elevationDrawingAssets.js, appendReportArtwork.js, compositionCapture.js and test/report09b-hybrid-artwork.test.mjs, with test/report08c-elevations.test.mjs. Rendered comparison: /admin/elevation-proof, preview only.

**REPORT-09B.2 — True product size and unapproved artwork treatments.** Physical product illustrations must preserve their authoritative dimensions and projected proportions at every supported room size.

- A product is drawn at its own dimensions through the drawing's own scale, in its installed orientation. No minimum width, height, radius or proportional enlargement may be applied to a physical product in an elevation, section, plan or report illustration.
- Minimum selectable interaction targets must remain independent of visible physical geometry. The front elevation's 24-unit target is transparent, is present only while editing and never appears in a document.
- Annotation clearance must remain independent of physical cabinet dimensions. Obstructions are the cabinet as drawn; clearance belongs to the annotation layout.
- A minimum line weight, an acoustic centre marker or a symbol for a product with no published size is not a cabinet dimension.
- Publication artwork treatments must never alter physical geometry, cabinet positions, driver arrangements or manufacturer product identity. Original manufacturer artwork must remain preserved: a treatment starts from the original pixels every time and is never stored as a product asset.
- Proof-only artwork treatments require explicit visual approval before being adopted into normal report publication. Until then reports carry the original artwork, and no report, drawing or export code may import a treatment. None is approved at the time of writing.

Enforced by cabinetDrawingSize.js, FrontElevation.jsx, FrontSpeakerArt.jsx (interaction target), frontElevationAnnotationLayout.js, SideElevation.jsx, SideViewSubwoofers.jsx, SideViewCentreCabinets.jsx, ReportSpeakerMarker.jsx and test/report09b2-cabinet-proportions.test.mjs, with test/front-elevation-edge-to-edge.test.mjs. Treatments: src/components/dev/elevationProof/artworkTreatments.js, reviewed at /admin/elevation-proof, master administrators in preview only.

### Technical Report seat comparison and export presentation

The seat comparison uses every available saved post-EQ seat curve. Preserve the separate P19 reference graph. Group matching traces at the same priority only, retain every seat label, distinguish primary and secondary line weights and flag absent curves. Never assume symmetry from layout. Enforced by bassResponseGraphAuthority.js and src/test/technical-report-bass-graphs.test.mjs.

Keep elapsed reassurance visible throughout active report creation and storage. Omit the standalone saved DSP sheet while retaining the underlying evidence and cabinet checks.

---

### The coordinated Technical Report commercial narrative (ADI-LANG-02)

The Technical Report's commercial narrative is six sections written in one request:
Design Intent, Spatial Resolution, Dynamic Range, Timbre Matching, System & Products
and The Subwoofer System. They are one document, written together, so each
observation is allocated to the section whose subject it actually is and explained
once. No observation, product reason, engineering result or illustrative example is
explained twice, and no section opens on the same sentence shape as another.

The Design Intent is mandatory. The other five are optional and are returned with an
empty text string where this design has no eligible observation: an omitted
observation stays absent and never attracts fallback commentary, and the report
prints nothing for it. Completeness is checked and never assumed: an unreadable
response, a draft that stopped before the mandatory section, and a draft that stopped
before a required evidence reference are each refused and distinguished from a
complete answer whose optional sections are legitimately empty. A refused or
incomplete response never replaces previously accepted wording.

Word budgets are page capacity, not style. A pillar's hard limit is the capacity of
the LIGHTEST composition the highlights page ever prints, so the writer can never add
a page to a short design by writing more. A heavier composition continues through the
existing REPORT-05B continuation authority, which moves WHOLE sections to a
continuation page and repeats the page heading: a pillar's heading, its results and
its observation always travel together. Accepted writing is never truncated,
suppressed or clipped to fit, no type size is reduced and no copy column narrowed to
raise a budget, and the overflow tolerance and fit guards are never weakened. The
targets are guidance and are never padded towards; the hard limits are not negotiable.

The Design Intent keeps the report's own accepted brief, carried whole. The Client
Proposal's `decision_summary` requirement is never appended to it: that text is
written for a proposal and would conflict with the report brief it would sit beside.

Enforced by `base44/shared/reportDesignIntent/commercialNarrative.js` (catalogue,
briefs, coordination rule, budgets), `designIntentBrief.js` (the report's own Design
Intent requirement), `buildDesignIntentWriterInput.js` (the six-section scope),
`reportDesignIntentRunner.js` (the failure-isolated attempt and the completeness
gate), `commercialSectionGuards.js` (the shared protections) and the browser-side
catalogue in `src/components/report/projectReport/commercialSectionCatalogue.js`.
Recorded in `docs/ADI_LANG_02_PAGE_CAPACITY.md`. Protected by
`test/report-design-intent.test.mjs`, `test/report07e-rewrite-design-intent.test.mjs`,
`test/design-intent-writing-contract.test.mjs`,
`src/test/adi-lang02-commercial-narrative.test.mjs` and
`src/test/adi-lang02-page-capacity.test.mjs`.

### One premium writer for both customer documents (ADI-WRITER-03A)

- The Technical Report and the Client Proposal are both written with the approved
  premium commercial writing authority: one provider, model and reasoning setting,
  stated once in `base44/shared/adiWriter/premiumWriter.js`. This covers first
  drafts, regeneration, section regeneration, rewrites and bounded corrections.
- Sharing a writer never merges the documents. Each keeps its own prompt, section
  contract, validator, subject emphasis and editorial purpose.
- There is no fallback model. An unavailable, refusing, incomplete, unreadable or
  differently modelled answer is a stated refusal, and accepted wording stands.
- No administrator setting changes the production writing model. The Writer
  Comparison harness and previews stay independent and never affect live documents.
- Relevant approved product knowledge must be proven in the FINAL provider request,
  never inferred from an import or an input builder. Only the specified products
  travel. A product figure explains a product; only published project evidence states
  what a cinema achieves.
- Opening, printing, downloading, viewing and manual edits never call a writer, and
  a change of writer never regenerates an existing document.
- Each writing operation records its writer, guidance and product source identifiers,
  brief presence, usage and outcome. Prompts, brief text and credentials are never
  part of that record.

### Product selection explanations (ADI-WRITER-03B)

- An individual product explanation must be commercially useful, relevant to the
  subject being assessed and grounded in the approved product knowledge and the
  project's own published evidence. Product knowledge explains a product; it never
  states what this cinema achieves.
- Explanations are written together in one premium request that sees every
  opportunity, the accepted narrative and the recorded brief. A request per parameter
  is not permitted. Each product capability is explained once.
- Leaving a subject unexplained is a valid answer and stays left out. A refused
  explanation is different: the report keeps its own wording there.
- An explanation occupies the existing product note or parameter card within the
  space that place has. It never adds a page, card, heading or smaller type, and it
  replaces commentary that only restated the printed result.
- Models, quantities, roles, positions, results, levels and seat scope stay
  deterministic. An explanation is shown only while the evidence, models, quantities,
  roles and stated positions it was written about are unchanged.
- Dealer wording and dealer omissions are never replaced while they still describe
  the design. Wording that no longer does is retained in the record and not printed.
- The operation is optional: one attempt, at most one bounded correction (REPORT-10,
  which supersedes the earlier rule of no correction), and no effect on whether a report
  can be produced. Opening, printing and downloading never call it.
- **Suitability is not motive (REPORT-10).** ADI may explain why a specified product
  suits its role, listening distance and published result without a recorded reason. A
  person's reason, wish or agreement needs a record that says the same thing: the mere
  presence of a brief or of installer comments is not enough. Recorded installer
  direction leads wherever it is relevant, and never changes a product or a result.
- **One correction, for wording only (REPORT-10).** Refused explanations that broke only
  correctable rules go back together once, with the same evidence, and meet the same
  rules. Omissions, factual refusals and repeated points are never retried. Accepted
  wording is never part of a correction and stands if it fails. A correction starts only
  where it can finish inside the wait the report already allows.
- **Seat scope travels with the result (REPORT-10).** A primary-seat result is never
  widened to all seats, a result that varies between seats is never called consistent,
  and coverage is never treated as output.
- No quota, minimum or target number of explanations is ever set. An omission records
  only the reason the writer itself stated, or that none was stated.
- Refused wording is never saved with a report. The report keeps rule names only. The
  administrator's record may add the word or short phrase that met the rule.
- A product with no confirmed specification may be named and its position explained.
  No technical characteristic may be claimed for it. MIKRO Ci has its own confirmed
  column.
- ARCHITECT 4-2 Mk II and Spitfire Cloud are confirmed technically equivalent
  (ADI-WRITER-03B.1) and share one approved writing record, `Specs Spitfire Q series!J`.
  Each keeps its own catalogue identity and is always written under the name specified.
  Their equivalence is never disclosed in customer copy unless requested. The original
  ARCHITECT 4-2 is a different product: no specification passes between it and either of
  them. The column's 132 dB and 138 dB entries are not approved for either loudspeaker.
- ARCHITECT 4-2 Mk II and Spitfire Cloud are manufacturer-confirmed as using an angled
  directional driver array (ADI-WRITER-03B.2). Approved wording is angled driver array,
  directional driver array and angled acoustic baffle. This is wording only: they are not
  among the seven array models, and line array, quasi line array and time-aligned array
  are never used for them. No other product gains array wording from this.

Enforced by `productCommentarySubjects.js`, `productCommentaryRequest.js`,
`productCommentaryGuards.js`, `productCommentaryRecord.js` and
`writeProductCommentary.js` in `base44/shared/reportDesignIntent/`, and
`src/components/report/projectReport/productCommentaryAuthority.js`. Protected by
`test/adi-writer-03b-product-commentary.test.mjs` and
`test/report10-product-commentary.test.mjs`. Evidence: `docs/REPORT_10_COMPLETION.md`.

**ADI-WRITER-03A** is enforced by `premiumWriter.js`, `writingProvenance.js`,
`base44/shared/proposalWriter/sectionRewriteGuidance.js` and
`base44/shared/productSheetContext.js`. Protected by
`test/adi-writer-03a-premium-parity.test.mjs`.

### HEALTH-22 · First opens and six-overhead grading

- A confirmed master administrator working in isolated dev data may create an internal test project when the account row is absent. Keep authenticated ownership. Never attach a dealer or consume credits on that path. Preserve Production eligibility checks and commercial holds.
- Claim an empty first version atomically per project across lazy and batch loads. Return the verified saved version. Never repeat an uncertain insert or silently select between multiple unlinked originals. Never open another version’s report when the loaded record is unresolved.
- P10 counts the physical middle pair once under TL/TR or TML/TMR. Preserve saved positions. New installations use the same corrected scoring authority.
- Regression coverage lives in test/health22-first-open.test.mjs and test/fixtures/health22-cinemas.json.

### ADI-POS · Fixed room geometry during initialisation, 24 December 2026

- Initialisation may write positions only for newly selected, unpositioned speaker roles in that update. Never move, resize, reorder or remove any seat, row, reference listening position, room boundary or room element. This includes doors, skylights, projectors and custom walls. An obstruction constrains a speaker. If no suitable position is clear, keep the existing start and warning. Never change the room to make a speaker fit.
- Newly installed complete overhead sets start mirrored front to back about the reference listening position. With six, the middle pair sits exactly halfway between the front and rear pairs. Preserve the existing locked mirroring and Free Move controls. Use a clear symmetric starting position even when the generic preset scored higher. Let the designer move speakers and see the actual results. Never move an installed speaker to complete a pair.
- Regression coverage in test/health22-first-open.test.mjs freezes every nested room input in the three clear and obstructed cinemas, checks the room and already installed positions after both installations, rerender and reselection, and protects the original saved design through version copying and reopening.

### HEALTH-23 — Reopening and creating replacement documents
A conflicting account must remain blocked and receive an ownership check instruction. Reopening an unchanged version cannot resolve account conflicts. Keep safe access to authorised existing files and explain paused creation. On explicit Technical Report updates refresh a stored stale snapshot from verified evidence before writing, even when fingerprints match. Preserve bass, evidence and narrative checks. Explicit Speaker Design creation may request a new PDF. Automatic companion saves must reuse a matching stored PDF. See docs/HEALTH_23_LEIGH.md.

### Documents & Assets after layout changes · 27 December 2026
- When earlier PDFs are outdated and the saved comparison is available, offer Update Technical Report and Update Speaker Design directly to the editor. Keep the previous PDF accessible and the reason under What changed? Explain which source documents are needed before updating the Client Proposal.
- Check and prepare the requested document for the active version. A successful comparison alone cannot establish report readiness. Show progress and allow cancellation. Continue only on matching verified results and approval by the existing report readiness checks. A failed read alone must never initiate a calculation or save.
- Live Impact keeps the moving item label and live results in both modes. Omit XYZ coordinates from the card.

### Client Proposal editorial review and pillar results · 27 December 2026
- Review the full verified proposal against its saved brief in the original generation request. Preserve every claim reference, scope and accepted brief item. Revalidate all edits. If time, availability or validation prevents improvement, keep the verified draft. End The Result with a specific benefit of owning this room.
- For individual designs, show a category minimum only from complete, scored evidence for the relevant group. Show the Primary result first and only at L3 or higher. Add Secondary at L2 or higher only alongside a qualifying Primary result. Otherwise omit Secondary. Never show a Secondary-only line. Use the actual minimum and standard print pills. Use the proposal ranges with P16 in Timbre Matching. Exclude assumed P15/P21 and keep P19 Primary only. Never infer a floor from the curated highlights. Never attach the first design’s result to a comparison.
- In a two-page design section, allow an editable approved cinema photograph between The Picture and The Sound only when the measured page can take it. Protect explicit image choices, body type and pagination.

### Background document checks · 27 December 2026

Full Client Proposal generation, comparison, regeneration and Technical Report narrative generation run their checks within the original request. A valid first draft needs no further writing. Retain the existing narrowly scoped wording correction. If a content rejection remains, automaticRedraft.js permits one independent replacement within the remaining writing budget. Use the same authorised provider, inputs, evidence, account, project and versions. Recheck the whole document. Never retry a write or accept a rejected passage to hide a failure. The Technical Report also rechecks the six sections and required design reasons. Optional product explanations keep their separate correction and omission rules.

Only final failures should interrupt the dealer. Keep deliberate edits and optional revisions to accepted wording available. The proposal timer shows elapsed time only. Approval and issuance remain separate.

### Proposal review and document storage · 24 December 2026

Use the owning account, project and applicable version together when selecting option guidance. A missing owner supplies no guidance. Keep the proposal specific to the brief and actual room. Avoid scripted scenes in each section. Preserve claim scope, validation and the existing correction boundary. Explain rejections using approved section names without exposing draft text. A missing preparation receipt warrants a fresh read before reporting uncertainty. Never treat it as proof of a different PDF or overwrite a conflicting receipt.


## Customer photographs in every Project Library (24 December 2026)

Use privateProjectImage for every customer upload. Authenticate each retrieval and check project membership, the visible asset and the private storage record against the same project and account. Store only the stable reference on the asset. Never fall back to a public upload. Keep Artcoustic marketing photographs public. Preserve approved version and usage rules in the editor, writer and PDF paths. Do not save signed or browser-local URLs in editable records. Limit new document access links to 60 seconds. Test both directions with ordinary dealer identities and verify the stored PDFs. Migrating a library record does not retire an existing public copy. Verify legacy URLs separately before release.

### Report and proposal photograph ownership

The report writer, its read-only comparison and proposal validation must restrict photographs by project, account and eligible version even for an administrator. Validate returned rows against that scope before using notes, computing approval revisions or passing any photo to the writer. Never infer ownership from the operator. Keep catalogue files public. A historical storage migration must preserve verified image identity and approval status, with separate checks for genuine replacements and edits.

## Bass Seating Guide (SEAT-08B, 27 December 2026)

The plan uses the existing coherent normalized subwoofer transfer, installed XYZ, live boundaries and applied electronics once, never theoretical node proximity, EQ, product output, amplifier power, headroom, SPL grading or RP22. No separate optimisation action. Row one sets the map height; check each seat at its own ear height. Seat XY, priority, view changes and band selection never rebuild the field. Changed applied tuning or physical inputs invalidate it. Keep both 30–60 Hz (default, SEAT-10R) and 20–120 Hz. SEAT-08D: smooth each response to 1/3 octave before assessing depth; narrow theoretical nulls are intentionally not flagged, and there is no separate sample-support or bandwidth rule. Preserve broad losses with a consistent, non-percentile reference. Only the Guide floors positive cancellation depth: 0–3 dB clear, 4–5 light red, 6+ progressively deeper red (historic scale; see §29 for the superseding risk thresholds and SEAT-07R/UAT-01 for overlay-only presentation). SEAT-10D colours on the white plan: 0–1 #FFFFFF, 2 #FAFAFA, 3 #F6F6F6, 4 #FAF0EF, 5 #DDA8A2, 6 #A5263D, then deeper red to 30 dB; map transitions blend depth, never colour, so no red reaches 0–3 dB. The Guide's section sits below Seat Priority in Seating Layout, open by default, its open state a browser preference separate from activation. Keep engineering precision and all report rounding unchanged. Enforced by `seatingGuide/guideAssessment.js`, `guideField.js`, `useBassSeatingGuide.js` and `experiments/seat-03/roomModeField.test.mjs`.

### Preliminary bass planning (SEAT-09B, 27 December 2026)

Only in the interactive Guide, without a specified active subwoofer, find the best arrangement for 1, 2 (starting view) and 4 sources. SEAT-10F: sources may stand on the front or rear wall in any split, including four along the rear or four behind the screen where buildable. Corner, quarter-width, third-width and centre singles, matching pairs, the front/rear centre pair and corner, quarter and third quads are seeded into the one Stage 1 search for both the Guide and the Room Mode Optimiser (standardArrangements.js). Screen or TV width is not a placement limit (SEAT-12A, 28 December 2026; supersedes the screen-width rule): front cabinets may stand behind the screen, outside it, beside a TV or in front corners, subject to wall, height and cabinet fit. The screen width only adds the four-behind-the-screen candidate. The Overlays menu, plan and Seating Layout share one setting and one calculation (guideStore.js, planService.js, fieldService.js); other quantities start only after the selected one is mapped; a superseded result is only shown dimmed while updating, and seat shading is kept while seats move or are reassessed. Each seat is assessed at its own ear height. ADI never moves, splits, resizes or redistributes seats; regression: test/seat10f-corrections.test.mjs. Use the existing Stage 1 search and its verified tuning on the actual preliminary geometry, not another optimiser or a preferred score. Use Stage 1's reference cabinet for geometry alone (600 mm high pending approval), bottoms 800 mm front and 100 mm rear. Keep the physical count separate from grouped calculations. Never apply, persist, publish, price or report preliminary arrangements. Actual cabinets and applied electronics take precedence immediately. Check seat drafts at ear height against the same field, re-evaluate placement only on settled input changes, and reject obsolete results. Keep the existing Guide assessment and neutral plan-only markers. Authority: seatingGuide/preliminaryPlacement.js, planService.js, guideInputs.js; regression: src/test/seat09b-preliminary.test.mjs, test/seat10b-arrangements.test.mjs, test/seat10b-services.test.mjs.

### Guide placement selection (SEAT-11A, 28 December 2026)

SEAT-11C/12A (28 December 2026): one sub is front or rear; two are both front, both rear or one each; four are always two front and two rear, with no wall selector. Each wall in use has its own placement: Corners, ¼ width, ⅓ width, plus Centre for a single sub on a wall. These combinations belong to the one shared Stage 1 candidate library (stage1CandidateLibrary.js), with one installation decision for the Guide and Room Mode Optimiser. Only buildable combinations are shown; matches are ranked by the existing Stage 1 evaluation, tuning and ordering. The recommendation is the starting selection. Choices are a browser view preference and never change a design, engineering result or report. Once products are selected the Guide uses the active subwooferInstances only. Authority: seatingGuide/layoutSelection.js, rankLayouts.js; regression: test/seat11a-layout-selection.test.mjs, test/seat12a-shared-authority.test.mjs.

## Seat priority appearance on the plan (SEAT-07R, 27 December 2026)

Primary seats carry a dark grey outline matching the Seat Priority controls, slightly thicker than the thinner neutral grey outline of Secondary seats. No brown outlines. UAT-01 supersedes earlier seat-fill guidance: the background overlay is the sole visual indication of bass cancellation risk. Never use cancellation to change seat fills or outlines. Preserve the Guide’s overlay transitions, scale, legend, bands, placement controls and calculations. Implemented in `RvSeatLayer.jsx` and `RvPlanCanvas.jsx`.

## 23. Designer authorship (REPORT-VOICE-01, 27 December 2026)

- The Technical Report and Client Proposal are authored on behalf of the originating dealer or design company. Its own design decisions, engineering work and recommendations are written as we, us and our, never "the designer", "the dealer" or "the installer".
- First person is not forced into every paragraph. Objective technical language and the established confident, understated style remain. Neither document reads as an independent assessment or an advertisement for Sound Proof.
- Only evidence-supported decisions and improvements are described. Designer comments and intent keep priority.
- One authority: `base44/shared/adiLanguage/designerAuthorship.js`, carried by `adiWriter/premiumWriter.js` to generation, regeneration and rewriting. Translation and product-only explanations opt out.
- **Enforced by** `test/report-voice01-authorship.test.mjs`.

## 24. Subwoofer mounting heights (SEAT-10H, 27 December 2026)

- Preliminary planning mounts cabinet bottoms 800 mm on the front wall and 100 mm on rear and side walls. A height the designer has stored always takes precedence and is never overwritten, including legacy 50 mm values. Each existing subwoofer keeps its own height; a newly introduced source takes its wall's default, never another subwoofer's height. Assessment, Improve Bass and Apply use the same per-source heights, and acoustic centres use the actual product dimensions.
- The Bass Seating Guide, Room Mode Optimiser, product assessment and Apply use the same front and rear heights, so assessed, applied, saved and reopened arrangements agree. Existing subwoofers keep their own height; new ones take the assessed height for the wall they stand on.
- One authority: `src/components/utils/subwooferMounting.js`.
- **Enforced by** `test/seat10h-installation.test.mjs` and `test/seat10h-height-consistency.test.mjs`.
- Improve Bass automatic placement candidates for two or four subwoofers are mirrored about the room centreline in plan from generation and refinement through admission and confirmation. Front and rear arrangements remain independent; evaluate all feasible standard combinations, including front quarter-width with rear corners. Single-sub placement may be asymmetric. Keep each installed cabinet's mounting height, the existing physical constraints, unrestricted manual placement and assessment, and the existing Starting Layout and Bass Seating Guide controls. Authority: `improveBassV2/lateralPlacementPolicy.js` and `improveBassV2/mirroredPlacementCandidates.js`.

## 25. Direct movement of seats and subwoofers (SEAT-10K, 27 December 2026)

- Dragging any seat moves all seats together, preserving seat spacing and relative row positions. Neither seats nor rows move independently by dragging. Selecting a seat is for the HUD and performance assessment only. The Bass Seating Guide is a visual overlay and never alters seating interaction, positioning rules or controls (SEAT-10Q, 28 December 2026; supersedes SEAT-10K and SEAT-10N seat movement).
- In Front Elevation a vertical drag changes only the held subwoofer's height. Horizontal pairing remains, and Side Elevation still adjusts the group's height.
- **Enforced by** `test/seat10k-interaction.test.mjs`.

## 26. Screen size and seating position (SCREEN-01A, 27 December 2026)

- A designer's screen-width change returns the RSP to the 57.5° horizontal viewing angle, including after manual positioning, and moves the whole seating layout with it. Seat and row spacing are preserved; the room length limits the move as one block. A locked seating tab keeps its seats.
- The designer may then move the RSP and seats freely. Opening a project and unrelated design changes never move seating.
- UAT-04/04A: Moving only the acoustic RSP preserves the established screen plane, screen dimensions and seating. Viewing distances, angles, grades and ADI screen recommendations therefore do not change. Front-stage speakers keep aiming at the RSP and fit between the wall and fixed screen where possible; identify genuine clearance shortfalls without moving the screen. Explicit aim-mode and product edits still use the existing automatic front-stage clearance behaviour. The original screen dropdown keeps its 57.5° and whole-layout movement; ADI Apply keeps seating fixed.
- Authorities: `src/components/hooks/useScreenSizeReposition.js` for screen width edits and `useRspScreenPlane.js` with `useFrontStageWallAlignment.js` for RSP-only clearance.
- **Enforced by** `test/screen01a-reposition.test.mjs`.

## 27. Actionable health notifications (GUARDIAN-03, 28 December 2026)

- A rejection nothing handled and a rejected proposal draft are recorded with unknown or
  retryable impact and do not email alone. They escalate at three matching occurrences in
  seven days, the same rule Guardian uses. Recent activity never establishes a cause.
- Confirmed dealer blockage, engineering integrity, data loss and security failures keep
  their immediate alerts. An occurrence that sends no email claims no notification slot.
- **Enforced by** `base44/shared/systemHealth/recurrence.js`, `incidentRecorder.js` and
  `test/guardian03-actionable-notifications.test.mjs`.

## 22. Client Proposal Method page (REPORT-06D, 26 December 2026)

- "What makes great cinema sound?" (section identifier, METHOD, heading, two-column introduction, Spatial Resolution, Dynamic Range, Timbre Matching and A considered approach) occupies ONE complete A4 page in every Client Proposal that carries it. The following section starts on a fresh page.
- The approved English wording is fixed in `METHOD_PAGE` (`proposalPackAuthority.js`), including the picture-quality comparison and the blue snooker ball. ADI never writes or rewrites it. Do not reintroduce the car, church, conversation or orchestra examples.
- Fit it with this page's own gaps first (`.pp-page--method` / `.pp-method__*` in `ProposalPackStyles.jsx`). Never remove or clip copy, reduce the page margins, scale the page or change global pagination.
- **Enforced by** `src/test/report06d-method-page.test.mjs`. It guards wording and spacing only; confirm any change to this page in the composed review and the exported PDF.

## 28. Continuous Design Freedom (UX-001, 28 December 2026)

Sound Proof is a professional design tool, not a linear wizard. Design is a continuous,
reversible conversation with the client. ADI recommends; the designer decides.

- Keep every applicable design section, control, manual configuration and comparison
  discoverable and revisitable before and after selection, optimisation, saving and
  recalculation. A completed step, recommendation, selected product or accepted design
  is never a reason to remove controls, alternatives or their route back.
- Do not automatically collapse an open design section, replace its controls with a
  read-only summary, force the next step, or navigate away because the designer made a
  choice or ADI finished. A designer can collapse and reopen a section at any time;
  respect their explicit expansion preference within the design session. An explicit
  navigation action may open the requested section.
- Keep valid alternative configurations available, including less favourable options,
  so a designer can demonstrate the trade-offs to a client. Recommend clearly in the
  existing green visual language, but never make recommendation synonymous with selection.
- Preserve deliberate engineering constraints, physical feasibility, permissions,
  frozen/issued/read-only states and genuine input dependencies. If a control is not yet
  applicable, keep its route discoverable and explain the prerequisite where meaningful.
  UX-001 does not require unsafe or invalid alternatives (including four subs on one wall),
  unlocking issued documents, repeating finished calculations, or exposing internal controls.
- Specifically, the Bass Seating Guide must retain 1, 2 and 4 subwoofer choices,
  front/rear location and all applicable corner, quarter, third and centre positions
  even when products have been specified. Four means two front plus two rear, with
  independent corner, quarter and third choices. Installed edits use actual product
  geometry and canonical instances; do not substitute reference assumptions.
- Changing or revisiting a design must use the existing canonical commit path and
  invalidate/recompute only affected engineering. Never present stale engineering as
  verified. Preserve physical and seating geometry except for explicit user edits and
  previously accepted positioning rules.
- Acceptance gate for every UI/workflow change: in hosted Preview, choose an option,
  revisit the original section, choose a valid alternative, return again, collapse and
  reopen manually, and check that current engineering reflects the actual design.
  Test at least one completed/optimised state and retain legitimate access restrictions.
  A violation is a commercial regression, not an optional UX enhancement.

**Enforced by** `test/stage1-selection-presentation.test.mjs`,
`test/subwoofer-progressive-workflow.test.mjs`, `test/seat14-wall-authority.test.mjs` and
`test/ux001-continuous-design-freedom.test.mjs`, with hosted interaction acceptance
required for changed design workflows.

The Subwoofer Layout selection presents the actual ADI arrangement count, exact
plans and response graphs, and only concise acoustic benefits supported by the
existing assessment. Distinguish a strongest option only where there is clear
evidence; do not portray equivalent options as inferior or the current design
as acoustically perfect. UAT-11 supersedes the outline rule: a bold Artcoustic green outline
denotes evidence-supported acoustic endorsement; the filled Selected button
alone denotes the designer's selected layout. Multiple genuinely comparable
placements can share endorsement. Do not change how a layout is applied. Keep all numerical comparison evidence and the expandable analysis;
use neutral metric labels, green for the strongest displayed results and red
for recorded design-limit concerns. This is presentation only: it does not
change drawing geometry, ranking, options, qualification or optimisation.

## 29. Preliminary cancellation guidance (SEAT-16G trial, 28 December 2026)

The Bass Seating Guide is a placement aid, not a calibrated response, SPL
prediction or RP22 result. Its acoustic model, source geometry, response graphs
and final engineering remain unchanged. Only its advisory assessment changes
for this trial, superseding the simple depth rule in SEAT-08D/16F: use the
unchanged broadband transfer to identify sustained troughs against both nearby
shoulders, capped at shared source drive; both must recover at least 3 dB
above the sustained trough (allow a sustained 1/12-octave recovery when
an adjacent cancellation depresses the shoulder average), with depth relative to the stronger capped
shoulder to account for unequal flanks. Do not penalise peaks, narrow
isolated notches or a uniform level reduction. Trial thresholds: caution at
6 dB sustained over 1/3 octave; significant cancellation at 10 dB over 1/6
octave or 8 dB over 1/2 octave. Colours indicate risk, not dB. No changes to
seating, speaker layouts, products, tuning, EQ, RP22, reports or persistence.
The fixed plan remains independent of seating, and individual seat checks
use the same rule at their ear heights. These thresholds are a Sound Proof
trial, not RP22 requirements; verify commercial usefulness before acceptance.

**Enforced by** `seatingGuide/guideAssessment.js` (Guide only).

## 30. Preliminary Subwoofer Layout cancellation judgement (UAT-07D, 31 December 2026)

A significant cancellation is a depression of at least 6 dB below the existing surrounding-response reference, continuously sustained for at least 10 Hz. Use the same existing reference, light smoothing and interpolated bandwidth for preliminary layout diagnostics and graph markers. Ignore isolated narrow nulls regardless of depth in this judgement. This is Artcoustic placement advice, not RP22 and not a direction to boost a null with EQ.

Compare only installable, genuinely assessed layouts. Within the same provisional qualification status, prefer materially better Primary cancellation evidence at 30–60 Hz, then 60–120 Hz, subject to the existing protections for Primary response and consistency, Secondary consistency and comparable useful output. Crossover integration may help upper-bass issues; it is never assumed to do so. Keep the original ranking when there is no clear improvement or when it requires an unresolved trade-off; no weighted score, quantity preference or cancellation-based disqualification. Preserve the UAT-07B presentation, Bass Seating Guide, search and tuning, validated commissioned choices, official RP22 and final engineering, saved designs and manual placements.

**Enforced by** `stage1PrimaryNullMarkers.js`, `stage1CancellationJudgement.js`, and `test/uat07d-cancellation-judgement.test.mjs`. The preliminary comparison and Guide guidance above are superseded where specified in §31.

## 31. Seat-led bass placement and shared cancellation evidence (UAT-08D, 31 December 2026)

Bass placement serves the occupied seats: find favourable seating, find favourable source positions for those seats, then confirm product-specific performance. The RSP is supporting evidence, not an independent 1 dB veto in preliminary comparisons. Prefer avoidance of material unresolved 30–60 Hz Primary cancellation, then individual Primary response quality, Primary consistency, Secondary response and consistency, and useful output. Keep existing seat and output safeguards and qualification criteria. Do not weight several weaker measures to override a material Primary concern, favour a cabinet count, or assume later tuning will correct a cancellation.

The Guide and Subwoofer Layout use the existing Layout detector on comparable full-precision 32-samples-per-octave transfer data, before applying the selected band. A significant event is at least 6 dB below the surrounding response continuously over at least 10 Hz, both inclusive. Individual Primary events are retained regardless of the average. This replaces the Guide-only SEAT-16G trial method, not its palette, bands, softened overlay, or base height. Keep all acoustic physics, existing electronic protection and decisions, final RP22 and output limits, placement geometry, editing and saved engineering authority unchanged. Nothing about the Artcoustic placement criterion constitutes an RP22 judgement.

**Enforced by** `stage1PrimaryNullMarkers.js`, `preliminaryAcoustics.js`, `stage1CancellationJudgement.js`, `guideCancellation.js` and `test/uat08d-seat-led-placement.test.mjs`.

UAT-09B supersedes only the fixed base-height presentation in §31: calculate
the unchanged Guide field at each distinct occupied absolute ear height, reuse
identical height planes, and present one plan with local height-specific seating
areas. Never combine worst-case heights or average acoustic scores. Exact current
XYZ listener evidence refines the existing softened ink near occupied positions;
seat symbols and acoustic judgement remain unchanged. No platform construction
model, additional controls, revised placement ranking or RP22 changes.


## 32. Commercial up front. Technical in the background. (UAT-11)

Sound Proof leads with commercially useful, natural design advice: what to
do, why, and what benefit it delivers. Put detailed engineering evidence
behind the advice, accessible in existing detailed analysis and technical
reports. All claims must be supported by actual evidence. Never suppress a
material limitation, weaken a safeguard, promise unverified calibrated
performance, or invent a benefit. Preserve the designer's freedom to choose.

For Subwoofer Layout, the existing unrounded seat-led evidence, materiality,
cancellation judgement, and seating protections support the displayed
advice; neither card copy nor outlines change an acoustic rank or verdict.
A green outline signifies endorsement and the filled Selected button
signifies selection. Share the outline across genuinely comparable layouts
without adding equivalence labels; a numerical advantage alone is not a
reason to change a good installation. Show a material benefit relative to the
starting design and disclose meaningful trade-offs. If evidence is missing
or stale, withhold endorsement. UAT-11A clarifies that an endorsement
is relative placement advice, not a preliminary qualification or an RP22
pass: when every arrangement has limitations, identify the strongest
practical starting point and state the remaining limitation. For presentation
only, corresponding exact acoustic centres in the same installation groups
and within 50 mm in 3D are the same practical installation when the existing
acoustic materiality and seat protections confirm equivalence. Larger moves
can also be acoustically equivalent; smaller moves never hide real acoustic
differences, newly affected seats, or output losses. This tolerance must never
change design identity, persistence, clearance or engineering calculations.
Preserve the arrangement count, drawings, curves, cancellation markers,
detailed analysis and UAT-10 integrated product selection.

**Enforced by** `stage1CommercialPlacementAdvice.js`, `Stage1LayoutCards.jsx`,
`Stage1SelectionSummary.jsx`, `test/uat11-commercial-placement-advice.test.mjs`
and `test/uat11a-practical-layout-equivalence.test.mjs`,
`test/permanent-requirements-guard.test.mjs`. All other application
surfaces follow this standing principle; UAT-11 changes only Subwoofer Layout.

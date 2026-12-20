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

## 6. Document integrity and verification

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

**Enforced by**

- `test/permanent-requirements-guard.test.mjs` for the mechanically checkable
  subset of this document.
- The existing suites under `test/` and `src/test/` for everything else.

---

## Working rules that follow from the above

1. Change the smallest thing that removes the defect.
2. When a printed size, measure or ratio changes, update the estimator that
   models it in the same change.
3. A visual correction is not accepted until it is seen in the exported
   document, not only in the preview.
4. Report what was actually verified and what was not. Missing acceptance
   evidence is stated as missing, never implied to be present.

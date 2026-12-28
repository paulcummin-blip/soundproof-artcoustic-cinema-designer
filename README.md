# Base44 App

## Standing requirements

`docs/SOUND_PROOF_PERMANENT_REQUIREMENTS.md` is the register of standing
application-wide requirements. Read the sections a change touches before
starting, and treat a violation as a regression defect.

**UX-001 — Continuous Design Freedom (permanent).** Sound Proof is not a linear
wizard. ADI recommends; the designer decides. Do not remove or automatically
collapse applicable design controls, manual settings or comparisons after a choice,
optimisation or save. Keep valid alternatives and a clear route back, including
less favourable designs; honour manual disclosure state and legitimate engineering,
permission and frozen-project restrictions. See §28 of the permanent requirements.
Every affected workflow requires a reversible hosted Preview interaction check.

Section 8 records the single source of drawing and engineering truth: the System
Designer owns the physical design, the published engineering evidence owns the
calculated performance, and every downstream document consumes both rather than
recreating them. Reuse the existing drawing, cabinet dimension, geometry,
engineering, scoring and typography authorities before creating anything new.

## ADI engineering principles

Before changing ADI placement, ranking, qualification or recommendation behaviour, read `docs/adi/ADI_ENGINEERING_PRINCIPLES.md` and `docs/adi/engineering-knowledge-register.json`. When an investigation confirms a weakness, record the lesson, evidence, accepted correction and regression test as part of the same work. See `docs/adi/README.md`.

## ADI editorial authority

Customer-facing text has three separate authorities and they must not be merged.
`docs/ADI_KNOWLEDGE.md` is what ADI knows, `base44/shared/adiLanguage/` is how it is
expressed, and the published engineering evidence is what is true. Read
`docs/ADI_LANGUAGE.md` before changing any guidance, weight, ceiling or selection rule,
and read §12A of the knowledge reference before activating or withholding a record.
Both references are reconciled record by record, and a record that states a project
result is never generalised. The regression suites that protect them are
`test/adi-lang01-language-authority.test.mjs`, `test/adi-lang01b-*.test.mjs`,
`test/adi-know-03-exceptional-coverage.test.mjs`, `test/adi-know-03-activation.test.mjs`
and `test/adi-knowledge-writers.test.mjs`.

## Language and region

`docs/ADI_INT_01_INTERNATIONAL.md` records the internationalisation presentation
rules, and §14 of the register records ADI-INT-01, ADI-INT-01.1 and ADI-INT-01.2.

Permanent requirement: project-scoped preference management must clearly identify
its target project and must never change the active design context. Language &
Region (`src/pages/Language.jsx`) therefore separates the signed-in user's own
defaults from one named project's document languages, shows that project's name,
client and reference in its header, reveals the effective language behind every
inherited document setting, and reads its project list from the same authorised
catalogue as the Project Library. Selecting a project there is a settings context
only: it never changes the project or design version open in System Designer, and
it never touches engineering state, publications or collaboration ownership.
Protected by `test/adi-int01.test.mjs`, `test/adi-int01-1-presentation.test.mjs`
and `test/adi-int02-language-scope.test.mjs`.

## iPad readiness

Section 11 of the register records IPAD-00. Sound Proof is scheduled for
dedicated iPad development and commercial validation in January 2027, and every
change from now on must leave that objective easier rather than harder. It is a
compatibility constraint on new work, not a mandate for a responsive redesign.

In practice: keep one viewport-height authority (`--workspace-height`, `100dvh`
with a `100vh` fallback) instead of assuming `100vh` is the visible screen; size
new layouts to the space they are given rather than to a desktop resolution;
prefer shared pointer events over mouse-only handlers and keep essential actions
reachable without hover; and never fork engineering, geometry or document
composition for a device. `docs/IPAD_READINESS.md` records the known limitations
carried into the January programme.

## Commercial editorial standard

Section 13 of the register records REPORT-07D.2: client-facing commercial copy is
its own authority, separate from the technical assessment and from internal
engineering diagnostics. The ADI Design Highlights commentary is a library of
complete, pre-authored paragraphs selected by the design's published results;
nothing is assembled at runtime and only verified configuration facts (subwoofer
quantity, assessed seating rows) are substituted. The Client Proposal keeps its
own sales authority and is never briefed with the report's commercial authority.

`docs/REPORT_07D_2R_EDITORIAL_LIBRARY.md` is the approved library for editorial
review: every selectable paragraph with its stable reference and eligibility
condition, the deterministic fallback path for Design Intent, the System &
Products wording options, and the eight review fixtures with the exact customer
text the application produces. Review copy there rather than in the report.

## ADI Language

Section 14 of the register records ADI-LANG-01. `base44/shared/adiLanguage/` is the
single shared editorial authority for intelligent customer-facing text: the voice,
the sixteen editorial subjects and a cumulative catalogue of approved editorial
lessons. It governs how an eligible observation is expressed. It never decides what
is true (ADI Engineering Evidence) or what is worth saying (ADI Commercial
Intelligence, which REPORT-07D.3's eligibility rules and PROPOSAL-05's strength
selection own).

It is composed into the prompt of both existing writers, the Client Proposal and the
Technical Report Design Intent, and never into the writer input, so an editorial
revision can never invalidate a fingerprint, a stored narrative or an issued
document. Selection is deterministic and budgeted, so the catalogue can grow without
the prompt growing with it.

ADI-LANGUAGE-01B makes the conditional guidance project-aware. The identity, the
example rule and the permanent editorial principles are always sent and never
consume one of the three specialist lesson positions. The specialist lessons are
ranked from a compact, allow-listed summary of the verified facts the writer already
holds (`projectRelevance.js`): seating, subwoofer deployment, channel and product
configuration, screen and room, published results, and recorded customer or dealer
priorities. Only a stated fact can exclude a lesson, relevance authorises no claim,
and array technology follows only the manufacturer-confirmed seven-model list, recorded
once in the shared product catalogue.

Three suites protect it: `test/adi-lang01b-project-aware-selection.test.mjs`,
`test/adi-lang01b-customer-brief-influence.test.mjs` and
`test/adi-lang01b-product-and-evidence-relevance.test.mjs`.

`docs/ADI_LANGUAGE.md` is the permanent reference. "Add this to ADI Language" is a
recognised development instruction: record the lesson, extract the principle, set
its scope and conditions, approve it, and add it to the catalogue in one place.

### ADI-LANG-02 — the coordinated Technical Report narrative

Section 17 of the register records ADI-LANG-02. The Technical Report's commercial
narrative is now SIX sections written in ONE request rather than the Design Intent
alone: Design Intent, Spatial Resolution, Dynamic Range, Timbre Matching, System &
Products and The Subwoofer System. `base44/shared/reportDesignIntent/commercialNarrative.js`
owns the catalogue, the six briefs, the coordination rule and the word budgets;
`buildDesignIntentWriterInput.js` scopes the writer input to all six;
`reportDesignIntentRunner.js` runs the attempt; `commercialSectionGuards.js` applies
the shared protections; `src/components/report/projectReport/commercialSectionCatalogue.js`
is the browser-side mirror used for review, editing and printing.

Three rules hold the design together:

- **One document, written once.** The writer is given all six sections together so it
  can decide which section carries which story before writing any of them. No
  observation, product reason or engineering result is explained twice.
- **A section with nothing to say is EMPTY, not filled.** Five sections are optional
  and come back with an empty `text`; the report prints nothing for them and no
  fallback commentary is substituted. The Design Intent is mandatory and is still
  refused when it arrives with no text.
- **Completeness is checked, never assumed.** `reportDesignIntentRunner.js` separates
  an unreadable response, a draft that stopped before a mandatory section, a draft
  that stopped before a required evidence reference, and a complete answer whose
  optional sections are legitimately empty.

The Design Intent keeps the report's own accepted brief: `designIntentBrief.js`
supplies the requirement whole and only the coordinated conciseness rule is appended,
so no accumulated editorial protection is dropped and the Client Proposal's
`decision_summary` requirement (which speaks of a proposal and of a Design Overview
the report does not have) never reaches the report writer.

Budgets are page capacity, not style. A pillar's hard limit is 75 words, derived
from the lightest composition the highlights page ever prints; heavier compositions
continue through the existing REPORT-05B continuation authority, which moves WHOLE
sections and never shrinks, clips or splits them. The derivation and the measured
page geometry are recorded in `docs/ADI_LANG_02_PAGE_CAPACITY.md`.

Run `node src/test/_p7-run.mjs test/report-design-intent.test.mjs
test/report07e-rewrite-design-intent.test.mjs test/design-intent-writing-contract.test.mjs
src/test/adi-lang02-commercial-narrative.test.mjs src/test/adi-lang02-page-capacity.test.mjs`.

## ADI Knowledge

Section 15 of the register records ADI-KNOW-01. `docs/ADI_KNOWLEDGE.md` is the
cumulative master reference for ADI Knowledge: the specialist understanding an
experienced Artcoustic designer brings to a project, classified K1 to K5 and kept
strictly subordinate to the engineering evidence, commercial intelligence and ADI
Language authorities.

Selected explanations reach both writers through `base44/shared/adiLanguage/adiKnowledge.js` within the existing subject budget. See section 12 of the master reference. Its per-publication source notes, including the
Education Library and the manufacturer report, live in `docs/adi/knowledge-review/`
and are indexed by `docs/adi/ADI_KNOWLEDGE_SOURCE_REVIEW.md`.

"Add this to ADI Knowledge" is a recognised development instruction: classify the
observation, cite its source, check it against the existing records, consolidate
rather than duplicate, state its conditions and exclusions, and approve it
explicitly before it can ever be used.

A record being documented is never the same as being executable. A record reaches a
writer only when it is listed in `adiKnowledge.js` and this cinema states the
condition the record is about. REPORT-08E narrowed K-A07-05 to one such condition:
it is offered only where the Parameter 14 evidence published both the selected
output target and the post-equalisation capability, never merely because a design
owns a subwoofer. The prohibition on reading that allowance as spare output is a
permanent protection in the ADI Language principles block, so the protection and the
explanation reach a writer independently. `test/report08e-equalisation-allowance.test.mjs`
proves both halves against the assembled prompt. The completed implementation, its
verification state and its restorable revision are recorded in
`docs/REPORT_08E_COMPLETION.md`; the ADI-LANG-012 selection limit it confirmed is an
outstanding requirement for ADI-KNOW-03, recorded in section 15 of
`docs/ADI_KNOWLEDGE.md`.

## Report capture and storage integrity

Section 16 of the register records REPORT-08A.

Drawing sheets are rasterised from the outermost drawing only, so nested SVG,
embedded images, definitions and transforms survive inside that raster; a failed
outer raster falls back to the nested drawings, and a sheet whose every raster
fails is captured untouched. Capture resolution, layout box and printed sizes are
unchanged. `src/components/library/drawingCaptureRaster.js` owns the raster step
and `src/components/library/preparedReportRaster.js` owns page preparation.

Capture yields to the browser on a time budget (`src/components/library/browserYield.js`),
skips the frame wait in a non-painting tab, and resumes exactly once when a frame
and a timeout race.

Every storage failure names the request that threw — private upload, upload
receipt reconciliation, stored-PDF verification, Library asset lookup or Library
record write — with endpoint, HTTP status, sanitised backend error, correlation
and export identities, receipt states, held-PDF state and build identities.
HTTP 409 and a missing upload acknowledgement are ambiguous outcomes, never
evidence of a failed upload. `exportStorageFailure.js` owns the stages, reasons
and evidence; `issuedExportDurability.js` owns recovery, so a retry reuses the
captured PDF and original operation identity and never uploads a second copy or
creates a second Library row.

Protected by `test/report08a-drawing-capture.test.mjs`,
`test/report08a-browser-yield.test.mjs` and
`test/report08a-storage-diagnostics.test.mjs`.

**REPORT-08C.1** — See docs/SOUND_PROOF_PERMANENT_REQUIREMENTS.md. Prepared elevation images bypass generic SVG style expansion and drawing rasterisation. Run node --test test/report08c-elevations.test.mjs. In System Health → PDF Export Performance inspect the last elevation capture in the same session, including elapsed time through registration and the longest foreground pause. Compare all three sheets at A4 and enlarged against the same verified design before accepting rendered quality.

**REPORT-09B** — Elevation sheets keep the original speaker artwork as independent full-resolution PDF images between the base drawing and its foreground. `elevationArtworkPlan.js` reads placement from the rendered drawing, `elevationArtworkPublication.js` splits it, `appendReportArtwork.js` embeds it. Never add a placement or size table there. Bump `ARTWORK_PUBLICATION_VERSION` when output for an unchanged drawing would change. Run `node --test test/report09b-hybrid-artwork.test.mjs test/report08c-elevations.test.mjs`, then compare rendered PDFs, including the fault and recovery conditions, at `/admin/elevation-proof` in preview. Setting `sp_elevation_artwork` to `off` in local storage restores the flattened sheet for comparison.

**REPORT-09B.2** — Elevation products are sized only by `src/components/room/cabinetDrawingSize.js`: true dimensions through the drawing scale, no minimum. Selection targets (`FrontSpeakerArt.jsx`) and label clearance (`frontElevationAnnotationLayout.js`) are separate. Candidate artwork treatments live in `src/components/dev/elevationProof/` and may not be imported elsewhere until one is approved by eye at `/admin/elevation-proof`. Run `node --test test/report09b2-cabinet-proportions.test.mjs`.

Technical Report seat comparison uses the saved per-seat curves via bassResponseGraphAuthority.js. See the permanent requirements, section 16.

### ADI-INT-01 · Language preferences

Open /Language. Users can add runtime language, script and region codes recognised by Intl, then save selections. Master administrators can register a shared option. A registered option indicates preference availability only. Account administrators manage their own defaults. Project overrides are shared by users with Sound Proof access to the owning account. Distributor defaults follow Account.parent_account_id.

The adiInternational function resolves access server-side and only exposes preferences. English originals remain in the existing document stores. The internal international/archive.js helpers expect an authorised, accepted source and its immutable revision. Callers must check project access and validate translated evidence before approval. No translation, issuance, regional conversion or UI language switching runs in this phase. Test with node --import ./test/_alias-register.mjs --test test/adi-int01.test.mjs.

### ADI-INT-01A · Measurement systems and whole-millimetre input

Metric is authoritative everywhere. Imperial (feet and inches) is offered only to a territory on the central policy's positive list in base44/shared/international/territoryMeasurement.js, never to a European territory and never decided by the selected language.

A user-entered physical dimension is converted with the exact constants (1 inch = 25.4 mm, 1 foot = 304.8 mm), converted completely, then rounded once to the nearest whole millimetre, halves away from zero. Metres stay canonical: 6248 mm is stored as 6.248 m, with no storage migration. Imperial display is eighth-inch feet and inches, derived from the metric value; metric millimetres display as whole millimetres.

Display and input meet only at src/components/units/LengthField.jsx and src/components/ui/StepperInput.jsx, through src/components/utils/measurementUnits.js. A typed value that displays identically to the stored dimension is not an edit, so switching units, focusing, leaving or reopening a field never rewrites geometry. Never round inside an acoustic, RP22 or ADI calculation: the whole-millimetre rule belongs at the input boundary alone.

Test with node --test test/adi-int01a-amendment1-whole-mm.test.mjs.

### ADI-WRITER-03A · Premium writing for both customer documents

`base44/shared/adiWriter/premiumWriter.js` names the provider, model and reasoning setting for the Technical Report and the Client Proposal. Change them there only. Backend functions read OPENAI_API_KEY and pass it in. A failure throws a safe reason code and is never retried on another model. Comparison and preview functions inject the platform gateway instead and stay independent.

Product guidance comes from `productSheetContext.js` and `adiWorkbookSpecs.js`. First drafts receive it through the writer input; section and passage rewrites through `proposalWriter/sectionRewriteGuidance.js`. The guidance files are hashed in `validatorSourceManifest.js`: update the hash with the file, and add the old identity to `reuseVerifiedIntent.js` only when no validation rule changed.

Provenance is stored on ProposalGeneration, on the report narrative record and in ProposalSection metadata after a section regeneration. Passage and wording rewrites write it to the function log.

Test with node --test test/adi-writer-03a-premium-parity.test.mjs. It intercepts fetch, so it reads the exact outgoing request and costs nothing.

### ADI-WRITER-03B · Product selection explanations

`generateReportProductCommentary` writes every product explanation in a Technical Report with one premium call, after the six-section narrative is accepted. `requestProductCommentary.js` is its only caller. The result is stored in the report snapshot at `payload.design_intent.product_commentary`, one entry per subject: `written`, `omitted` or `refused` (rule id only).

To add or move a subject, edit `base44/shared/reportDesignIntent/productCommentarySubjects.js` and its browser mirror `productCommentaryAuthority.js`; the test compares them. Character limits come from measured printed pages, so measure again before raising one. Claim rules live in `productCommentaryGuards.js`.

Refusals and failures are recorded in System Health as REPORT_PRODUCT_COMMENTARY_OMITTED at low severity, with rule ids and no wording.

Test with node --test test/adi-writer-03b-product-commentary.test.mjs. Provider answers there are mock text and say nothing about writing quality.

Product knowledge for writing lives in `base44/shared/adiWorkbookSpecs.js` (figures) and `base44/shared/productSheetContext.js` (technology). ARCHITECT 4-2 Mk II and Spitfire Cloud share one approved record in each, under their own names; the original ARCHITECT 4-2 is separate. After editing either file, update its hash in `validatorSourceManifest.js` and add the previous validator fingerprint to `SAME_RULES` in `reuseVerifiedIntent.js` if no rule changed.

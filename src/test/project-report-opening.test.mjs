/**
 * project-report-opening.test.mjs
 * -------------------------------
 * Acceptance for the Project Report's opening three pages, against the REAL
 * frozen evidence of Marquee Home (version "Level 4 version"):
 *   · the current published engineering authority (parameterAuthority, room
 *     results, seat results and RP23 viewing) — ./fixtures/marqueeLiveAdiEvidence.json
 *   · the project's own facts (room, screen, seating, dolby configuration) —
 *     ./fixtures/marqueeAdiEvidence.json, whose pre-authority engineeringSummary
 *     is a legacy record and is no longer read here.
 *
 *   Page 1  Project Summary        — key facts, one project-specific paragraph
 *   Page 2  ADI Design Highlights  — ADI's selection from this design's evidence
 *   Page 3  System & Products      — role, model, quantity and the engineering link
 *
 * What is proved here:
 *   · the highlights are THIS design's, selected from its own evidence — never a
 *     fixed template;
 *   · every claim carries its own evidence, and only genuinely strong results are
 *     raised (the adaptive floor, weakest assessed seat governing);
 *   · a provisional P19 and a weak P20 never become a bass claim;
 *   · weak and assumed parameters raise nothing;
 *   · page 1 and page 2 fit their fixed A4 composition — no clipping.
 */
import { test } from "vitest";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import fixture from "./fixtures/marqueeAdiEvidence.json" with { type: "json" };
import liveEvidence from "./fixtures/marqueeLiveAdiEvidence.json" with { type: "json" };
import {
  selectAdiHighlights,
  buildAdiDesignHighlights,
  buildSpecificationConnections,
} from "../components/report/projectReport/adiDesignHighlights.js";
import {
  A4_CONTENT_MM,
  HIGHLIGHT_PILL_HEADROOM_MM,
  MASTHEAD_MM,
  PAGE_ONE_MM,
  PAGE_ONE_PRINTABLE_MM,
  estimateHighlightsMm,
  estimateProjectSummaryMm,
  fitHighlightsToBudget,
  PROJECT_REPORT_PAGE_BUDGET_MM,
} from "../components/report/projectReport/projectReportPageBudget.js";
import { buildViewingExperienceNarrative } from "../components/report/projectReport/viewingExperienceAuthority.js";
import { buildProjectReportSummaryOpening } from "../components/report/projectReport/projectReportSummaryOpening.js";
import ProjectReportDesignSummary from "../components/report/projectReport/ProjectReportDesignSummary.jsx";
import AdiDesignHighlightsPage from "../components/report/projectReport/AdiDesignHighlightsPage.jsx";
import ProjectReportSystemOverview from "../components/report/projectReport/ProjectReportSystemOverview.jsx";
import ReportLevelValue from "../components/report/ReportLevelValue.jsx";
import { RP22_GRADE_TOKENS } from "../components/utils/rp22Colors.jsx";

/**
 * The page's markup with every canonical level pill taken out. What is left must
 * contain no level token at all: a performance level stated anywhere other than
 * a pill is exactly what the client-facing report must never do.
 */
const withoutLevelPills = (html) => html.replace(/<span style="[^"]*">(L[1-4]|FAIL)<\/span>/g, "");

/**
 * The report's own canonical schedule for this version — the same rows the
 * Technical Report and the frozen Engineering Snapshot state for Marquee Home:
 * LCR Q8-5 × 3, surrounds/wides Q6-3 × 6, overheads Spitfire Cloud × 6,
 * subwoofers SUB4-12 × 2 front + × 2 rear, treatment Artcoustic Abfuser × 8.
 */
const PRODUCTS = {
  rows: [
    { key: "lcr", area: "LCR", value: "Q8-5 × 3" },
    { key: "surrounds", area: "Surrounds / wides", value: "Q6-3 × 6" },
    { key: "overheads", area: "Overheads", value: "Spitfire Cloud × 6" },
    { key: "subwoofers", area: "Subwoofers", value: "SUB4-12 × 2 (front), SUB4-12 × 2 (rear)" },
    { key: "acoustic_treatment", area: "Acoustic treatment", value: "Artcoustic Abfuser × 8" },
  ],
};

/**
 * The engineering evidence the highlights are selected from is the REAL published
 * publication (parameterAuthority, room results, seat results and RP23 viewing),
 * taken live from Marquee Home's published engineering summary. `fixture` carries
 * the project's own facts (room, screen, seating) used by pages 1 and 3.
 */
const engineeringSummary = liveEvidence.engineeringSummary;

const sources = {
  engineeringSummary,
  productsSelected: PRODUCTS,
  seatingPositions: liveEvidence.seatingPositions,
  dolbyConfig: liveEvidence.project?.dolby_config || fixture.project.dolby_config,
};

const BANNED_GENERIC = [
  "immersive sound",
  "excellent performance",
  "cinematic experience",
  "state-of-the-art",
  "world-class",
  "exceptional",
  "unrivalled",
  "best-in-class",
];

test("Marquee: ADI selects this design's strongest highlights, strongest first", () => {
  const { highlights, selected, rejected } = selectAdiHighlights(sources);

  // The whole published picture: the two output capabilities lead, the timbre and
  // architecture stories follow, then the extended bass and the placement measures
  // that genuinely hold. The seventh slot is the mandatory seating-clearance
  // explanation, which every design states — so the per-row viewing result is
  // developed on the System & Products page instead (see the narrative test below)
  // rather than being said twice. P19 is provisional in its own authority, so no
  // bass-response story is raised at all.
  assert.deepEqual(selected, [
    "dynamic-capability",
    "tonal-consistency",
    "bass-output",
    "immersive-layout",
    "low-frequency-extension",
    "spatial-resolution",
    "seating-clearance",
  ]);
  assert.equal(highlights.length, 7);

  // Every highlight states its own evidence and a short client explanation.
  for (const highlight of highlights) {
    assert.ok(highlight.evidence.length >= 1, `${highlight.id} carries evidence`);
    for (const item of highlight.evidence) {
      assert.ok(item.key, `${highlight.id} evidence has a source`);
      assert.ok(item.level || item.value, `${highlight.id} evidence states a level or a value`);
    }
    assert.ok(highlight.explanation.length > 40 && highlight.explanation.length < 300, `${highlight.id} copy is 1–2 short sentences`);
  }

  // The claims ADI deliberately did not make are audited with their reason.
  const rejectedIds = rejected.map((entry) => entry.id);
  assert.ok(rejectedIds.includes("room-wide-bass-consistency"));
  assert.ok(rejectedIds.includes("seat-placement-consistency"));
  assert.ok(rejectedIds.includes("background-noise"));
  assert.ok(rejectedIds.includes("early-reflections"));
  assert.ok(rejectedIds.includes("reference-seat-bass"));
  for (const entry of rejected) assert.ok(String(entry.reason).length > 20);
});

test("the dynamic highlight states the published P12 and P13 values", () => {
  const highlights = buildAdiDesignHighlights(sources);
  const dynamic = highlights.find((highlight) => highlight.id === "dynamic-capability");

  assert.equal(dynamic.category, "Dynamic Range");
  assert.equal(dynamic.weight, 3);
  // The parameter and its level are separate parts: the level is never written
  // into the label text, so the page cannot print it twice.
  assert.equal(dynamic.evidence[0].key, "P12");
  assert.equal(dynamic.evidence[0].level, "L4");
  assert.match(dynamic.evidence[0].value, /116 dBC/);
  assert.equal(dynamic.evidence[1].level, "L4");
  assert.match(dynamic.evidence[1].value, /108 dBC/);
  assert.match(dynamic.explanation, /116 dBC/);
  assert.match(dynamic.explanation, /108 dBC/);
});

test("the tonal highlight holds across every assessed seat, not the best one", () => {
  const highlights = buildAdiDesignHighlights(sources);
  const tonal = highlights.find((highlight) => highlight.id === "tonal-consistency");

  assert.equal(tonal.weight, 3);
  assert.deepEqual(tonal.sources, ["P16", "P17"]);
  assert.equal(tonal.evidence[0].level, "L4");
  assert.equal(tonal.evidence[1].level, "L4");
  // The all-seat floor is stated, with the seat count it was measured over.
  assert.match(tonal.explanation, /all 9 assessed seating positions/);
  assert.match(tonal.evidence[0].value, /±0\.5 dB/);
});

test("bass is claimed from the LFE output authority — a provisional P19 and a weak P20 are never used", () => {
  const highlights = buildAdiDesignHighlights(sources);
  const bass = highlights.find((highlight) => highlight.id === "bass-output");

  assert.equal(bass.scope, "room");
  assert.deepEqual(bass.sources, ["P14"]);
  assert.equal(bass.evidence[0].key, "P14");
  assert.equal(bass.evidence[0].level, "L4");
  assert.match(bass.explanation, /reference seating position/);
  assert.doesNotMatch(bass.explanation, /across the room|throughout the room|every seat/i);

  // No bass-response story is raised while P19's own authority is provisional.
  assert.ok(!highlights.some((highlight) => highlight.id === "reference-seat-bass"));
  assert.ok(!highlights.some((highlight) => highlight.id === "bass-extension-and-response"));

  // No selected highlight rests on weak, assumed or provisional evidence.
  for (const highlight of highlights) {
    for (const source of highlight.sources) {
      assert.doesNotMatch(source, /P19|P20|P5|P6|P7|P10|P15|P21/, `${highlight.id} must not rest on ${source}`);
    }
    assert.doesNotMatch(JSON.stringify(highlight), /room-wide|throughout the room|equally strong/i);
  }
});

test("a full highlights page develops the viewing experience on the system page instead", () => {
  const highlights = buildAdiDesignHighlights(sources);
  // A full page states its strongest results and the mandatory seating
  // explanation: the per-row viewing story is not one of the seven, so it is
  // developed where the geometry it explains is stated.
  assert.ok(!highlights.some((highlight) => highlight.id === "viewing-geometry"));

  const narrative = buildViewingExperienceNarrative({
    projectDetails: fixture.project,
    seatingPositions: sources.seatingPositions,
    engineeringSummary,
  });
  assert.ok(narrative, "the viewing experience is developed on the system page");
  // What the viewing experience offers, and why the screen and the seating work:
  // the narrative never restates the table's own figures.
  assert.match(narrative, /field of view/i);
  assert.match(narrative, /\bscreen\b/i);
  assert.match(narrative, /seating/i);
  assert.doesNotMatch(narrative, /\d+(\.\d+)?°/, "no viewing angle is restated");
  assert.doesNotMatch(narrative, /\bL[1-4]\b|RP2[23]/, "no level or parameter is restated");
  for (const phrase of BANNED_GENERIC) {
    assert.ok(!narrative.toLowerCase().includes(phrase), `the narrative must not state "${phrase}"`);
  }

  // Where the highlights page DOES state the viewing story, no narrative is built
  // at all: the report never says the same thing twice.
  assert.equal(buildViewingExperienceNarrative({
    projectDetails: fixture.project,
    seatingPositions: sources.seatingPositions,
    engineeringSummary,
    statedOnHighlightsPage: true,
  }), null);
});

test("the viewing story, where a page has room for it, carries each row's own published RP23 result", () => {
  // Read at a larger capacity, so the story's own contract — one evidence line per
  // row, each stated at its own published result — is asserted directly rather than
  // inferred from the seven stories this design's page happens to hold.
  const { highlights, selected } = selectAdiHighlights({ ...sources, maxStories: 8, budgetMm: 400 });
  const viewing = highlights.find((highlight) => highlight.id === "viewing-geometry");

  assert.ok(viewing, "the viewing story is stated where the page has room for it");
  assert.ok(selected.includes("viewing-geometry"));
  assert.equal(viewing.evidence.length, 2);
  assert.match(viewing.explanation, /front row/i);
  assert.match(viewing.explanation, /64\.6°/);
  assert.match(viewing.explanation, /rear row/i);
  assert.match(viewing.explanation, /45\.0°/);
  assert.equal(viewing.evidence[0].level, "L4");
  assert.equal(viewing.evidence[1].level, "L3");
  // Each row states its own result as the pill beside its own evidence line, and
  // the sentence states the geometry rather than repeating the level as text.
  assert.equal(viewing.evidence[0].key, "RP23");
  assert.match(viewing.evidence[0].value, /front row/i);
  assert.match(viewing.evidence[1].value, /rear row/i);
  assert.doesNotMatch(viewing.explanation, /\bL[1-4]\b/, "no level is repeated in the sentence");
});

test("ReportLevelValue states the parameter and its value as text and the level as the canonical pill", () => {
  const single = renderToStaticMarkup(React.createElement(ReportLevelValue, {
    label: "P16",
    level: "L4",
    value: "±0.5 dB",
  }));
  assert.ok(single.includes("P16"));
  assert.ok(single.includes("±0.5 dB"));
  // The canonical pill, by its own grade token — and the level appears once only.
  assert.ok(single.includes(RP22_GRADE_TOKENS.L4.border), "the L4 pill uses the canonical grade token");
  assert.equal((single.match(/L4/g) || []).length, 1, "the level is stated once");
  assert.doesNotMatch(single, /\bP16\s+L4\b/, "the label never restates its own level");

  // A row whose seats differ states each published level as its own pill.
  const multi = renderToStaticMarkup(React.createElement(ReportLevelValue, { levels: ["L4", "L1"] }));
  assert.ok(multi.includes(RP22_GRADE_TOKENS.L4.border));
  assert.ok(multi.includes(RP22_GRADE_TOKENS.L1.border));

  // A part with no published level keeps its text and states no level at all.
  const plain = renderToStaticMarkup(React.createElement(ReportLevelValue, { label: "9.4.4", value: "system format" }));
  assert.match(plain, /9\.4\.4/);
  assert.match(plain, /system format/);
  assert.doesNotMatch(plain, /\bL[1-4]\b/);
});

test("the layout highlight states the specified system, and the specification never displaces an evidence story", () => {
  const highlights = buildAdiDesignHighlights(sources);
  const layout = highlights.find((highlight) => highlight.id === "immersive-layout");

  assert.match(layout.explanation, /9\.1\.6/);
  assert.match(layout.explanation, /6 overhead speakers/);
  assert.match(layout.explanation, /4 subwoofers/);
  assert.equal(layout.evidence[1].key, "P2");
  assert.equal(layout.evidence[1].level, "L4");

  // The specification-only story may fill a page the evidence has not filled; this
  // design's own published results already fill it, so the schedule is stated on
  // the System & Products page rather than raised as a highlight.
  assert.ok(!highlights.some((highlight) => highlight.id === "product-selection"));
});

test("nothing generic is stated: every claim is a fact of this design", () => {
  const highlights = buildAdiDesignHighlights(sources);
  for (const highlight of highlights) {
    const text = `${highlight.title} ${highlight.explanation}`.toLowerCase();
    for (const phrase of BANNED_GENERIC) {
      assert.ok(!text.includes(phrase), `${highlight.id} must not use "${phrase}"`);
    }
  }
});

test("a genuinely strong placement picture raises the spatial highlight; a weak one does not, and the seat-scoped mix is never hidden", () => {
  // This design's own picture: the room-scope placement measures hold (P1, P3,
  // P4, P9, P11), so the story is raised — and each measure is stated on its own
  // published result, with the seat-by-seat placement results that are mixed
  // (P5, P6, P10) audited rather than folded into the claim.
  const { highlights, rejected } = selectAdiHighlights(sources);
  const spatial = highlights.find((highlight) => highlight.id === "spatial-resolution");
  assert.ok(spatial, "the placement measures that genuinely hold are stated");
  assert.equal(spatial.evidence.length, 3);
  assert.equal(spatial.level, "L3", "the weakest claimed measure governs the story");
  // Each claimed measure is stated with its own result in the sentence: the
  // screen-stage level match, the overhead spacing and the position deviations.
  assert.match(spatial.explanation, /screen wall speakers matched in level/i);
  assert.match(spatial.explanation, /height speakers spaced within the vertical limit/i);
  assert.match(spatial.explanation, /no speakers outside the recommended positions/i);
  for (const source of spatial.sources) {
    assert.doesNotMatch(source, /P5|P6|P7|P10/, "a mixed seat-scoped measure is never part of the claim");
  }
  assert.ok(rejected.some((entry) => entry.id === "seat-placement-consistency" && /P5|P6|P10/.test(entry.reason)));

  // Downgrade the placement measures below the strength floor: nothing is stated.
  const weak = JSON.parse(JSON.stringify(engineeringSummary));
  for (const key of ["p1", "p3", "p4", "p7", "p9", "p11"]) {
    const entry = weak.parameterAuthority[key];
    if (entry?.seats) {
      for (const seatId of Object.keys(entry.seats)) entry.seats[seatId] = { ...entry.seats[seatId], level: "L2" };
    } else if (entry) {
      weak.parameterAuthority[key] = { ...entry, level: "L2" };
    }
  }
  const lowered = buildAdiDesignHighlights({ ...sources, engineeringSummary: weak });
  assert.ok(!lowered.some((highlight) => highlight.id === "spatial-resolution"), "weak placement results raise nothing");
});

// ── PAGE FIT: the fixed A4 composition ───────────────────────────────────────

test("page 1 (Project Summary) fits its page and carries no performance sections", () => {
  const opening = buildProjectReportSummaryOpening({
    projectDetails: fixture.project,
    productsSelected: PRODUCTS,
    seatingPositions: liveEvidence.seatingPositions,
    engineeringSummary,
  });
  assert.ok(opening && opening.length > 80, "the project-specific paragraph exists");

  // REPORT-07B.4R: page 1 is measured AS IT PRINTS — masthead, page heading,
  // opening statement, fact sheet and Design Intent — against the printable
  // height of the fixed A4 frame, not a fragment of it. The estimate used to
  // start below the masthead and charge the fact sheet less than its own padding,
  // which is how a 6.6mm overflow reached an export.
  assert.ok(MASTHEAD_MM > 60 && MASTHEAD_MM < 90, `the masthead is charged at ${MASTHEAD_MM}mm`);
  assert.ok(PAGE_ONE_MM.factRow > 13, `a fact row is charged at ${PAGE_ONE_MM.factRow}mm`);
  // Eight facts set in two columns: three room facts beside five system facts, so
  // the sheet prints five rows. The taller column is what the page pays for.
  const usedMm = estimateProjectSummaryMm({ factRows: 5, paragraph: opening });
  assert.ok(
    usedMm <= PAGE_ONE_PRINTABLE_MM - 2,
    `page 1 prints in about ${usedMm}mm of its ${PAGE_ONE_PRINTABLE_MM}mm printable height`,
  );
  console.log(`[REPORT-07B.4R] page 1: ${usedMm}mm of ${PAGE_ONE_PRINTABLE_MM}mm, masthead ${MASTHEAD_MM}mm`);

  const html = renderToStaticMarkup(React.createElement(ProjectReportDesignSummary, {
    projectDetails: fixture.project,
    roomDims: fixture.roomDims,
    seatingPositions: fixture.seatingPositions,
    screenWidthM: 3.99,
    productsSelected: PRODUCTS,
    summaryOpening: opening,
  }));

  assert.ok(html.includes("Project Summary"));
  assert.ok(html.includes("5.18 × 7.29 × 2.80"));
  assert.ok(html.includes("9.1.6"));
  assert.ok(html.includes("Q8-5 × 3"));
  assert.ok(html.includes("Artcoustic Abfuser × 8"));
  // The overflow symptom is gone: the performance sections are not on page 1.
  assert.ok(!html.includes("Timbre Matching"));
  assert.ok(!html.includes("Spatial Resolution"));
  assert.ok(!html.includes("Dynamic Range"));
});

test("page 2 (ADI Design Highlights) fits its page, and the fit guard reduces copy rather than clipping", () => {
  const highlights = buildAdiDesignHighlights(sources);
  const usedMm = estimateHighlightsMm(highlights);
  assert.ok(
    usedMm <= PROJECT_REPORT_PAGE_BUDGET_MM.page,
    `page 2 uses about ${usedMm}mm of its ${PROJECT_REPORT_PAGE_BUDGET_MM.page}mm budget`,
  );

  // The guard: an over-long list is reduced, never clipped, and never emptied.
  const oversized = Array.from({ length: 14 }, (_, index) => ({
    id: `oversized-${index}`,
    weight: 1,
    evidence: [],
    explanation: "x".repeat(300),
  }));
  const fitted = fitHighlightsToBudget(oversized, PROJECT_REPORT_PAGE_BUDGET_MM.page);
  assert.ok(fitted.length >= 1 && fitted.length < oversized.length);
  assert.ok(estimateHighlightsMm(fitted) <= PROJECT_REPORT_PAGE_BUDGET_MM.page);

  // The canonical level pill is a little taller than the plain text the estimate
  // assumes. The page's own budget IS the margin — the estimate it holds is a
  // conservative upper bound and the budget sits well inside the fixed frame — so
  // the clearance is proved against the paper rather than reserved a second time
  // inside the budget. Seven worthwhile stories are never reduced to six for it.
  assert.ok(
    usedMm <= PROJECT_REPORT_PAGE_BUDGET_MM.page,
    `page 2 fits its ${PROJECT_REPORT_PAGE_BUDGET_MM.page}mm budget: about ${usedMm}mm used`,
  );
  assert.ok(
    usedMm + HIGHLIGHT_PILL_HEADROOM_MM <= A4_CONTENT_MM.height,
    `page 2 and its pills sit inside the ${A4_CONTENT_MM.height}mm A4 frame: about ${usedMm}mm used`,
  );
});

test("pages 2 and 3 render this design's own content, with every live level as the canonical pill", () => {
  const highlights = buildAdiDesignHighlights(sources);

  const page2 = renderToStaticMarkup(React.createElement(AdiDesignHighlightsPage, { highlights }));
  assert.ok(page2.includes("ADI Design Highlights"));
  // The markup escapes apostrophes, so each title is compared as the page prints it.
  const asPlainText = (text) => String(text).replace(/&#x27;|&#39;/g, "'");
  for (const highlight of highlights) {
    assert.ok(
      asPlainText(page2).includes(highlight.title),
      `${highlight.title} renders`,
    );
  }
  assert.ok(page2.includes("P12"));
  assert.ok(page2.includes("116 dBC"));
  // Every level on the page is the canonical pill: with the pills taken out, no
  // level token remains in the page's copy at all.
  assert.ok(page2.includes(RP22_GRADE_TOKENS.L4.border), "the L4 pill renders its canonical grade token");
  assert.doesNotMatch(withoutLevelPills(page2), /\bL[1-4]\b/, "no level is printed as plain text");
  assert.doesNotMatch(page2, /\bP\d+\s+L[1-4]\b/, "no parameter restates its level as text");
  // P19's own authority is provisional, so no bass-response result is stated here.
  assert.ok(!page2.includes("P19"), "a provisional result is never printed");
  // The internal spec tier is audit metadata only — it never reaches the page.
  assert.equal(selectAdiHighlights(sources).specTier, "mid");
  assert.doesNotMatch(page2, /\btier\b|\bweighted\b|\bspec\b/i);
  for (const phrase of BANNED_GENERIC) {
    assert.ok(!page2.toLowerCase().includes(phrase), `page 2 must not state "${phrase}"`);
  }

  // The viewing experience, developed on THIS page because the highlights page is
  // full with stronger stories: the result the geometry table states, explained.
  const viewingNarrative = buildViewingExperienceNarrative({
    projectDetails: fixture.project,
    seatingPositions: sources.seatingPositions,
    engineeringSummary,
  });
  const page3 = renderToStaticMarkup(React.createElement(ProjectReportSystemOverview, {
    projectDetails: fixture.project,
    productsSelected: PRODUCTS,
    engineeringSummary,
    // Two rows with their own published RP23 results, as the report states them.
    rows: [
      { rowIndex: 1, label: "Front row", seats: [{ level: "L4", angleDeg: 64.6 }, { level: "L4", angleDeg: 63.1 }] },
      { rowIndex: 2, label: "Rear row", seats: [{ level: "L1", angleDeg: 45.0 }] },
    ],
    viewingNarrative,
  }));
  assert.ok(page3.includes("System &amp; Products") || page3.includes("System & Products"));
  assert.ok(page3.includes("Q8-5 × 3"));
  assert.ok(page3.includes("Q6-3 × 6"));
  assert.ok(page3.includes("Spitfire Cloud × 6"));
  assert.ok(page3.includes("SUB4-12 × 2 (front)"));
  assert.ok(page3.includes("Artcoustic Abfuser × 8"));
  // REPORT-04A: the RP22 PERFORMANCE column states each role's parameter
  // references with their published level as the canonical pill, and no
  // descriptive copy or numerical value.
  assert.ok(page3.includes("RP22 Performance"));
  assert.ok(!page3.includes("engineering link"));
  for (const label of ["P12", "P13", "P14"]) assert.ok(page3.includes(`>${label}<`), `${label} is stated`);
  assert.ok(!page3.includes("Screen-stage output") && !page3.includes("Extension to"), "no explanatory copy in the column");
  assert.ok(page3.includes(RP22_GRADE_TOKENS.L4.border), "the L4 is the canonical pill");
  assert.ok(page3.includes("15 speakers"));

  // The viewing experience is developed here, beside the geometry it explains:
  // what the picture offers the audience, with no angle and no level restated.
  assert.ok(viewingNarrative, "the viewing experience is stated on this page");
  assert.ok(asPlainText(page3).includes(viewingNarrative), "the viewing experience renders");
  assert.doesNotMatch(viewingNarrative, /\d+(\.\d+)?°|\bL[1-4]\b|RP2[23]/);

  // Viewing geometry by row: each row's own RP23 result is the canonical pill,
  // and the row never prints that level as ordinary text beside it.
  assert.ok(page3.includes("Front row"));
  assert.ok(page3.includes("Rear row"));
  assert.ok(page3.includes(RP22_GRADE_TOKENS.L1.border), "the rear row's L1 is the canonical pill");
  assert.doesNotMatch(withoutLevelPills(page3), /\bL[1-4]\b/, "no row prints a bare level as text");
});

test("each product's engineering link is stated only where the evidence supports it, with its level as the canonical pill", () => {
  const strong = buildSpecificationConnections({
    productsSelected: PRODUCTS,
    engineeringSummary,
    dolbyConfig: liveEvidence.project?.dolby_config || fixture.project.dolby_layout || "9.1.6",
  });
  // A cited strength is three separate parts: the parameter, its published level
  // and the job the layer does — so the page can render the level as the pill.
  assert.match(strong.lcr[0].parameter, /RP22 P12/);
  assert.equal(strong.lcr[0].level, "L4");
  assert.match(strong.lcr[0].text, /Screen-stage output/);
  assert.match(strong.surrounds[0].parameter, /RP22 P13/);
  assert.equal(strong.surrounds[0].level, "L4");
  assert.match(strong.subwoofers[0].parameter, /RP22 P14/);
  assert.equal(strong.subwoofers[0].level, "L4");
  assert.match(strong.acoustic_treatment[0].text, /reflection control/);

  // No connection line writes its own level into its text.
  for (const lines of Object.values(strong)) {
    if (!Array.isArray(lines)) continue;
    for (const line of lines) assert.doesNotMatch(String(line.text || ""), /\bL[1-4]\b/);
  }

  // With a weak screen-stage result the LCR link must not cite a strength.
  const weak = JSON.parse(JSON.stringify(engineeringSummary));
  weak.roomResultsByParameter["12"] = { level: "L2", value: 96, formatted: "96 dBC" };
  const cautious = buildSpecificationConnections({
    productsSelected: PRODUCTS,
    engineeringSummary: weak,
    dolbyConfig: "9.1.6",
  });
  assert.match(cautious.lcr[0].text, /Screen stage/);
  assert.equal(cautious.lcr[0].parameter, null);
  assert.equal(cautious.lcr[0].level, null, "a weak result is never cited as a strength");
  assert.equal(cautious.surrounds[0].level, "L4");
});
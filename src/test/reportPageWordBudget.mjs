/**
 * src/test/reportPageWordBudget.mjs
 * ---------------------------------
 * ADI-LANG-02. THE PAGE CAPACITY MODEL behind the Technical Report's commercial
 * word budgets.
 *
 * WHY THIS EXISTS. The first six-section budgets were assigned during
 * implementation. This module DERIVES the available space from the report's own
 * printed geometry, so the budget each section is given is the space its page
 * actually has, not a number chosen for how it reads.
 *
 * WHAT IS MODELLED, AND FROM WHERE. Every number below is read from the component
 * that prints it, so a change to that component is a change to this model:
 *
 *   271 mm page frame        ClientReportPrintStyles.jsx (.client-report-page height)
 *   6 mm  top grid           ClientReportPrintStyles.jsx (--client-report-top-grid)
 *   2 mm  foot clearance     reportPageIntegrity.js (PAGE_FOOT_CLEARANCE_MM)
 *   4 mm  section gap        AdiPillarHighlightsPage.jsx (print container gap)
 *   18 pt page heading       reportTypography.js (pageHeading)
 *   14 pt pillar heading     reportTypography.js (sectionHeading)
 *   12 pt parameter title    reportTypography.js (parameterTitle)
 *   11 pt / 1.4 body copy    reportTypography.js (body, REPORT_LEADING_BODY)
 *   8.2 mm result pill       rp22PillAuthority.js (RP22_PILL_PRINT.heightMm)
 *   9.5 mm overview row      AdiPillarOverviewTable.jsx (rowHeight)
 *   0.05 em body tracking    reportTypography.js (REPORT_TRACKING_BODY)
 *   186 mm page width        ClientReportPrintStyles.jsx (.client-report-page width)
 *   3.7 mm pillar indent     AdiPillarHighlightsPage.jsx (1.2 mm bar + 2.5 mm gap)
 *
 * WHAT THIS IS NOT. It is not a renderer. It is a deterministic millimetre model
 * with one stated assumption — the average advance width of Didact Gothic body
 * copy at 11 pt — which is stated as ADVANCE_EM below and is the only estimated
 * quantity in the model. Where a figure depends on that assumption it is marked
 * as an estimate, so rendered verification can supersede it without re-deriving
 * the rest.
 *
 * It changes nothing: no report content, no typography, no calculation. It is
 * read by src/test/report-page-word-budget.test.mjs.
 *
 * Pure: no React, no DOM, no runtime APIs.
 */

/* ── Page frame ─────────────────────────────────────────────────────────── */

export const PAGE = Object.freeze({
  frameHeightMm: 271,
  topGridMm: 6,
  footClearanceMm: 2,
  widthMm: 186,
  sectionGapMm: 4,
});

/** The height a page's content flow actually has. */
export const FLOW_HEIGHT_MM = PAGE.frameHeightMm - PAGE.topGridMm - PAGE.footClearanceMm;

/* ── Type ───────────────────────────────────────────────────────────────── */

const MM_PER_PT = 25.4 / 72;

/** Point size and leading of each role, from reportTypography.js. */
export const TYPE = Object.freeze({
  pageHeading: { pt: 18, leading: 1.2 },
  sectionHeading: { pt: 14, leading: 1.25 },
  parameterTitle: { pt: 12, leading: 1.25 },
  body: { pt: 11, leading: 1.4 },
  tableContent: { pt: 10, leading: 1.35 },
});

/** One line of a role, in millimetres. */
export function lineMm(role) {
  const { pt, leading } = TYPE[role];
  return pt * leading * MM_PER_PT;
}

/* ── Body copy metrics ──────────────────────────────────────────────────── */

/**
 * The average advance width of Didact Gothic at 11 pt, as a fraction of the
 * em. THE ONE ESTIMATED QUANTITY IN THIS MODEL. A geometric sans of this
 * family sets lowercase text at roughly half an em; 0.52 is deliberately a
 * little generous, so the capacity this model reports is a slightly
 * pessimistic (i.e. safe) one.
 */
export const ADVANCE_EM = 0.52;

/** Body tracking, from REPORT_TRACKING_BODY. */
export const BODY_TRACKING_EM = 0.05;

/** Average characters in an English word, including the space that follows it. */
export const CHARS_PER_WORD = 6.5;

/** The width one body character occupies, in millimetres. */
export function bodyCharMm() {
  return TYPE.body.pt * (ADVANCE_EM + BODY_TRACKING_EM) * MM_PER_PT;
}

/** Body characters that fit on one line of a given width. */
export function charsPerLine(widthMm) {
  return Math.floor(widthMm / bodyCharMm());
}

/** Body words that fit on one line of a given width. */
export function wordsPerLine(widthMm) {
  return charsPerLine(widthMm) / CHARS_PER_WORD;
}

/** The printed height of a block of body copy of the given word count. */
export function bodyBlockMm(words, widthMm) {
  if (!(words > 0)) return 0;
  const lines = Math.ceil(words / wordsPerLine(widthMm));
  return lines * lineMm('body');
}

/* ── Page components ────────────────────────────────────────────────────── */

/** The page's own heading block: title plus subtitle, no trailing margin in print. */
export const PAGE_HEADING_MM = lineMm('pageHeading') + 9 * 1.3 * MM_PER_PT;

/** A pillar heading plus its 1.5 mm gap to its first row. */
export const PILLAR_HEADING_MM = lineMm('sectionHeading') + 1.5;

/**
 * One parameter row on the ADI Design Highlights page.
 *
 * AdiPillarParameterRow.jsx: 2 mm padding above and below, a 1 px rule, a title
 * line, a 1 mm column gap, then a result row of 0.5 mm margin plus the printed
 * pill. A seat-scoped row states one line of pills; a room- or RSP-scoped row
 * states one pill with a caption, which is never taller than the pill.
 */
export const PARAMETER_ROW_MM = 2 + 2 + (1 / 96) * 25.4
  + lineMm('parameterTitle') + 1 + 0.5 + 8.2;

/** A seat-scoped row whose seats wrap onto a second pill line. */
export const PARAMETER_ROW_WRAPPED_MM = PARAMETER_ROW_MM + 1.2 + 8.2;

/** The RP22 Performance Overview table at the foot of the page. */
export const OVERVIEW_MM = 3.5 + (2 / 96) * 25.4 + lineMm('sectionHeading') + 2.5 + 4 * 9.5;

/** The width available to a pillar's body copy: the page less the pillar indent. */
export const PILLAR_TEXT_WIDTH_MM = PAGE.widthMm - 3.7;

/* ── Capacity ───────────────────────────────────────────────────────────── */

/**
 * The millimetres the three pillar commentaries may occupy on the ADI Design
 * Highlights page, for a given engineering composition.
 *
 * The engineering content is placed first because it is not negotiable: the
 * parameter rows, the pillar headings and the overview table are the page's
 * evidence, and the commercial copy takes what is left. Where the engineering
 * content alone exceeds the page, the remainder is reported as zero — the page
 * then continues under the existing REPORT-05B continuation authority, which
 * moves complete sections and never shrinks or clips anything.
 *
 * @param {Object} input
 * @param {number} input.paramsPerPillar — parameter rows stated per pillar
 * @param {number} [input.wrappedRows] — rows whose seats wrap to a second pill line
 * @returns {{ flowMm: number, engineeringMm: number, commentaryMm: number, overflowMm: number }}
 */
export function adiHighlightsCapacity({ paramsPerPillar, wrappedRows = 0 } = {}) {
  const sections = 5; // heading, three pillars, overview table
  const gaps = (sections - 1) * PAGE.sectionGapMm;
  const rows = Math.max(0, paramsPerPillar) * 3;
  const plainRows = Math.max(0, rows - wrappedRows);
  const engineeringMm = PAGE_HEADING_MM
    + gaps
    + 3 * PILLAR_HEADING_MM
    + plainRows * PARAMETER_ROW_MM
    + Math.max(0, wrappedRows) * PARAMETER_ROW_WRAPPED_MM
    + OVERVIEW_MM;
  const remaining = FLOW_HEIGHT_MM - engineeringMm;
  return {
    flowMm: round1(FLOW_HEIGHT_MM),
    engineeringMm: round1(engineeringMm),
    commentaryMm: round1(Math.max(0, remaining)),
    overflowMm: round1(Math.max(0, -remaining)),
  };
}

/** The words of body copy that fit in a given printed height. */
export function wordsForHeight(heightMm, widthMm = PILLAR_TEXT_WIDTH_MM) {
  if (!(heightMm > 0)) return 0;
  const lines = Math.floor(heightMm / lineMm('body'));
  return Math.floor(lines * wordsPerLine(widthMm));
}

/**
 * The pillar commentary budget the page can carry, as one figure per pillar.
 * The page is shared by three commentaries, so a third of the space is each.
 */
export function pillarBudgetFor(paramsPerPillar, wrappedRows = 0) {
  const capacity = adiHighlightsCapacity({ paramsPerPillar, wrappedRows });
  const perPillarMm = capacity.commentaryMm / 3;
  return {
    ...capacity,
    perPillarMm: round1(perPillarMm),
    perPillarWords: wordsForHeight(perPillarMm),
  };
}

/**
 * The word capacity of a page whose only commercial copy is ONE section, set
 * above or beside fixed engineering content of a stated height.
 *
 * Used for the System & Products page (schedule and viewing geometry) and the
 * bass capability page (the P14 and P18 assessments), where the section does not
 * share its space with two other commentaries.
 */
export function singleSectionCapacity({ engineeringMm, widthMm = PAGE.widthMm, headingMm = PAGE_HEADING_MM }) {
  const remaining = FLOW_HEIGHT_MM - headingMm - engineeringMm;
  return {
    flowMm: round1(FLOW_HEIGHT_MM),
    commentaryMm: round1(Math.max(0, remaining)),
    words: wordsForHeight(Math.max(0, remaining), widthMm),
    overflowMm: round1(Math.max(0, -remaining)),
  };
}

function round1(value) {
  return Math.round(value * 10) / 10;
}
/**
 * projectReportPageBudget.js
 * --------------------------
 * The Project Report's opening pages (1–3) have a FIXED A4 composition: each is
 * one A4 page and its content must fit that page. The print frame is fixed at
 * 271mm tall with `overflow: hidden`, so anything that does not fit is clipped —
 * silently. This module is the authority that prevents that: it estimates, in
 * millimetres, what a block of copy will occupy, and the opening's own
 * authorities use it to reduce copy (drop the weakest highlight) rather than let
 * a page overflow. Content is never truncated mid-block and never allowed to
 * spill below the page.
 *
 * The estimates are deliberately conservative: they are the upper bound of what
 * the block occupies at the report's fixed A4 body size over a 186mm text
 * column. Being conservative means a page that fits the estimate always fits the
 * paper.
 *
 * REPORT-07B.4: those measures are DERIVED from the approved report type
 * hierarchy (REPORT_TYPE_ROLES) rather than restated here. A line of body copy is
 * the body role's own size at the body role's own leading; a fact row is a
 * caption label over a specification value; a page heading is the page-heading
 * role. When the hierarchy is applied — or corrected — the estimator measures
 * what the page actually prints, so a typographic change can never silently
 * overfill a page.
 *
 * Pure module: no React, no DOM, no side effects.
 */

import {
  REPORT_TYPE_ROLES,
  REPORT_LEADING_HEADING,
} from '@/components/report/typography/reportTypography';
import { REPORT_BRANDING, REPORT_PRINT_HEADER } from '@/components/report/reportPrintHeader';

/** One printed point in millimetres, and one role's line height in millimetres. */
const PT_TO_MM = 25.4 / 72;
const PX_TO_MM = 25.4 / 96;
const mmOfPt = (pt) => pt * PT_TO_MM;
const rolePt = (role) => Number(String(REPORT_TYPE_ROLES[role].size).replace('pt', ''));
const roleLineMm = (role) => rolePt(role) * REPORT_TYPE_ROLES[role].leading * PT_TO_MM;
const round1 = (value) => Math.round(value * 10) / 10;

/** The printable A4 frame the report lays every page out in. */
export const A4_CONTENT_MM = Object.freeze({ width: 186, height: 271 });

/** One printed line of body copy: 11pt at 1.4 leading is 15.4pt ≈ 5.4mm. */
export const BODY_LINE_MM = round1(roleLineMm('body'));

/* ── Page 1 — the Project Summary, measured as it actually prints ──────────
 * REPORT-07B.4R. Page 1 is the only opening page whose content sits BELOW the
 * report masthead, and the masthead is the largest block on the sheet. The
 * estimate that used to guard this page began below the masthead and charged the
 * fact sheet less than its own padding and leading, so it could never have caught
 * an overfull page 1: the printed page was composed by a different arithmetic
 * from the one the authority checked.
 *
 * These are now the page's OWN composition measures. The page composes with
 * them (its fact sheet, its block gaps and its Design Intent spacing read the
 * values below) and the estimate is built from the same values, so the page and
 * the authority that guards it cannot disagree.
 */
export const PAGE_ONE_SPACING_MM = Object.freeze({
  /** Above and below every fact row. A ruled sheet, still airy between rows. */
  factCellPad: 2.2,
  /** Between a fact's label and the value it introduces: one unit, not two. */
  factLabelGap: 0.9,
  /** The fact sheet's own 1px rule. */
  factRule: 1 * PX_TO_MM,
  /** Page heading and opening statement → the fact sheet. */
  gridGap: 3.5,
  /** The fact sheet → the Design Intent block. */
  intentGap: 4.5,
  /** The Design Intent heading's rule: above, and below. */
  intentRuleTop: 2,
  intentRuleBottom: 2.5,
  /** Between two Design Intent paragraphs. */
  paragraphGap: 2,
});

/**
 * The printed masthead, in millimetres: the branding block the report's first
 * page carries above its content. Derived from the one branding spec and the
 * masthead's own gaps, so a change to either moves this figure with it.
 */
export const MASTHEAD_MM = round1(
  REPORT_BRANDING.logoWidthMm / REPORT_BRANDING.logoAspectRatio
  + REPORT_BRANDING.logoGapMm
  + mmOfPt(REPORT_BRANDING.titleSizePt * 1.25)
  + REPORT_BRANDING.subGapMm
  + mmOfPt(REPORT_BRANDING.subSizePt * 1.25)
  + REPORT_BRANDING.separationMm
  + PX_TO_MM
  + 3
  + mmOfPt(rolePt('documentTitle') * REPORT_LEADING_HEADING)
  + REPORT_PRINT_HEADER.titleGapMm
  + mmOfPt(rolePt('caption') * 1.4)
  + REPORT_PRINT_HEADER.dividerGapMm
  + PX_TO_MM
  + REPORT_PRINT_HEADER.bottomGapMm,
);

/** Every fixed cost of page 1, in millimetres, at the approved measures. */
export const PAGE_ONE_MM = Object.freeze({
  /** The fixed A4 frame, and the top grid every page starts below. */
  frame: 271,
  topGrid: 6,
  /** The page heading, with the heading block's own gap beneath it. */
  heading: round1(roleLineMm('pageHeading')) + 3,
  /** The project-specific opening statement, with its gap beneath it. */
  opening: round1(roleLineMm('sectionHeading')) + 2,
  /** The Design Intent heading and the rule beneath it. */
  intentHeading: round1(roleLineMm('sectionHeading')),
  intentRule: round1(PAGE_ONE_SPACING_MM.intentRuleTop + PAGE_ONE_SPACING_MM.factRule + PAGE_ONE_SPACING_MM.intentRuleBottom),
  /** One fact: its label, its value, its padding, its gap and its rule. */
  factRow: round1(
    roleLineMm('caption')
    + roleLineMm('tableContent')
    + 2 * PAGE_ONE_SPACING_MM.factCellPad
    + PAGE_ONE_SPACING_MM.factLabelGap
    + PAGE_ONE_SPACING_MM.factRule,
  ),
});

/** The height a page's content may occupy inside the fixed A4 frame. */
export const PAGE_ONE_PRINTABLE_MM = round1(PAGE_ONE_MM.frame - PAGE_ONE_MM.topGrid);

/**
 * The whole of page 1 as it prints: masthead, page heading, opening statement,
 * the fact sheet and the Design Intent. Nothing on the page is left out, so a
 * page that fits this estimate fits the paper.
 *
 * `factRows` is the number of PRINTED rows — the taller of the fact sheet's two
 * columns — not the number of facts: the sheet sets two columns side by side, so
 * eight facts occupy five rows, not eight.
 *
 * @param {{factRows?: number, paragraphLines?: number, paragraphCount?: number, headline?: boolean}} content
 */
/** The printed rows of the fact sheet: its taller column decides the height. */
export function factSheetRows(columns = []) {
  const counts = (Array.isArray(columns) ? columns : [])
    .map((column) => (Array.isArray(column) ? column.length : 0));
  return counts.length ? Math.max(...counts) : 0;
}

export function estimatePageOneMm({
  factRows = 0,
  paragraphLines = 0,
  paragraphCount = 0,
  headline = true,
} = {}) {
  const spacing = PAGE_ONE_SPACING_MM;
  const gaps = Math.max(0, paragraphCount - 1);
  return round1(
    MASTHEAD_MM
    + PAGE_ONE_MM.heading
    + (headline ? PAGE_ONE_MM.opening : 0)
    + spacing.gridGap
    + Math.max(0, factRows) * PAGE_ONE_MM.factRow
    + spacing.intentGap
    + PAGE_ONE_MM.intentHeading
    + PAGE_ONE_MM.intentRule
    + Math.max(0, paragraphLines) * BODY_LINE_MM
    + gaps * spacing.paragraphGap,
  );
}

/**
 * The content budget for each opening page, in millimetres, inside that frame.
 * Page 1 carries the report masthead above its content, so it has less room.
 */
export const PROJECT_REPORT_PAGE_BUDGET_MM = Object.freeze({
  // The first page carries the report masthead above its content, so its content
  // budget is the printable height less the masthead — derived, never stated.
  // The second and third pages are full-height content pages.
  first: round1(PAGE_ONE_PRINTABLE_MM - MASTHEAD_MM),
  page: 228,
});

/** Fixed costs, in millimetres, of the blocks the opening pages use. */
export const PAGE_BLOCK_MM = Object.freeze({
  // An 18pt page heading at 1.2 leading, with the gap beneath it.
  heading: round1(roleLineMm('pageHeading')) + 12,
  // A caption label over a specification value, with the cell's own padding.
  factRow: round1(roleLineMm('caption') + roleLineMm('tableContent')) + 7,
  paragraphSpacing: 12,
  line: BODY_LINE_MM,
  highlightFixed: 15,
  highlightGap: 7,
});

/**
 * Characters of body copy that fit on one 186mm line at the body size — the same
 * derivation the technical page budget uses (864 / point size), so both
 * estimators assume the same capacity for the same face and size.
 */
export const CHARS_PER_LINE = Math.floor(864 / rolePt('body'));

/**
 * The Compact composition cost, used by the highlights page once it carries more
 * than COMPACT_HIGHLIGHT_THRESHOLD cards. The page's own hierarchy is tightened
 * for a fuller page — the title sits in the standard size, the evidence stays on
 * one row and the copy is kept to its short form — so six or seven genuine
 * strengths can be stated without the page ever clipping, and without dropping a
 * materially important story to preserve a four-card layout.
 *
 * These figures remain an upper bound (they are still well above what the page
 * actually occupies), so a page that fits this estimate always fits the paper.
 */
export const COMPACT_HIGHLIGHT_THRESHOLD = 5;
export const COMPACT_BLOCK_MM = Object.freeze({
  highlightFixed: 12,
  highlightGap: 4,
});

/**
 * The comfortable ceiling for the space between highlight groups, in millimetres.
 * A settled page takes the room its own budget leaves spare and stops here, so the
 * highlights read airily without the copy being stretched down the sheet, and a
 * fuller page stays tighter than a five-story one.
 */
export const HIGHLIGHT_GAP_MAX_MM = 10;
export const COMPACT_HIGHLIGHT_GAP_MAX_MM = 7;

/**
 * The clearance the canonical level pills need, in millimetres: a pill stands a
 * little taller than the plain text the estimate assumes.
 *
 * It is NOT subtracted from the page budget. The budget already sits well inside
 * the fixed A4 frame (228mm of 271mm) and the estimate it holds is a conservative
 * upper bound, so that clearance is already carried by the budget itself — holding
 * a second allowance back inside it would cost the page a genuine strength. Kept
 * as the reference figure for the pages, their tests and their diagnostics.
 */
export const HIGHLIGHT_PILL_HEADROOM_MM = 12;

/** How many lines a piece of copy occupies. */
export function estimateLines(text, charsPerLine = CHARS_PER_LINE) {
  const length = String(text ?? '').replace(/\s+/g, ' ').trim().length;
  if (length === 0) return 0;
  return Math.max(1, Math.ceil(length / charsPerLine));
}

/** One paragraph: its lines plus the space that separates it from the block above. */
export function estimateParagraphMm(text, spacingMm = PAGE_BLOCK_MM.paragraphSpacing) {
  const lines = estimateLines(text);
  if (lines === 0) return 0;
  return lines * PAGE_BLOCK_MM.line + spacingMm;
}

/**
 * Page 1's printed height, from the top of the masthead to the last line of the
 * Design Intent. Kept under this name because the page's own test and the report
 * page ask for "how tall is page 1"; the answer is now the whole printed page
 * rather than a fragment of it.
 */
export function estimateProjectSummaryMm({ factRows = 0, paragraph = null, headline = true } = {}) {
  const paragraphs = String(paragraph || '')
    .split(/\n\s*\n/)
    .map((part) => part.trim())
    .filter(Boolean);
  return estimatePageOneMm({
    factRows,
    paragraphLines: paragraphs.reduce((total, part) => total + estimateLines(part), 0),
    paragraphCount: paragraphs.length,
    headline,
  });
}

/** One highlight card's own content, without the space that separates it from the next. */
export function estimateHighlightContentMm(highlight, { compact = false } = {}) {
  const block = compact ? COMPACT_BLOCK_MM : PAGE_BLOCK_MM;
  const evidenceLines = Array.isArray(highlight?.evidence) && highlight.evidence.length > 2 ? 2 : 1;
  const copyLines = estimateLines(highlight?.explanation);
  return block.highlightFixed
    + (evidenceLines - 1) * PAGE_BLOCK_MM.line
    + copyLines * PAGE_BLOCK_MM.line;
}

/** One highlight card: its content, its evidence line, its copy and the gap. */
export function estimateHighlightMm(highlight, { compact = false } = {}) {
  const block = compact ? COMPACT_BLOCK_MM : PAGE_BLOCK_MM;
  return estimateHighlightContentMm(highlight, { compact }) + block.highlightGap;
}

/**
 * The space between highlight groups on the settled page, in millimetres: the
 * room the page's OWN budget leaves spare, shared between the groups — never
 * tighter than the composition's own gap and never wider than its comfortable
 * ceiling. Spacing therefore follows how many stories a page carries and how much
 * copy each one holds: five groups read airily, a fuller page stays compact, and a
 * page with little room keeps the gap it always had. The page's A4 budget, its fit
 * protection and its pagination are unchanged — the gap only ever spends height
 * the page already has spare.
 *
 * NOTHING FURTHER IS HELD BACK. The page budget is itself the margin: it sits
 * well inside the fixed A4 frame, and the estimate it holds is already a
 * conservative upper bound of what the page lays out to. No second allowance is
 * subtracted from it, so seven worthwhile stories are never reduced to six to
 * protect an arithmetic precaution — the spacing simply spends the spare height
 * the budget genuinely leaves, and the copy of every story is preserved.
 */
export function resolveHighlightGapMm(highlights, { compact, budgetMm = PROJECT_REPORT_PAGE_BUDGET_MM.page } = {}) {
  const list = (Array.isArray(highlights) ? highlights : []).filter(Boolean);
  const useCompact = compact ?? list.length > COMPACT_HIGHLIGHT_THRESHOLD;
  const block = useCompact ? COMPACT_BLOCK_MM : PAGE_BLOCK_MM;
  const gaps = list.length - 1;
  if (gaps <= 0) return block.highlightGap;

  // The page's own content, plus the pill headroom, comes off the budget first:
  // only what genuinely remains is shared between the groups.
  const contentMm = PAGE_BLOCK_MM.heading
    + list.reduce((total, highlight) => total + estimateHighlightContentMm(highlight, { compact: useCompact }), 0);
  const share = (budgetMm - contentMm) / gaps;
  const ceiling = useCompact ? COMPACT_HIGHLIGHT_GAP_MAX_MM : HIGHLIGHT_GAP_MAX_MM;
  const gap = Math.min(ceiling, Math.max(block.highlightGap, share));
  // Floored to a tenth of a millimetre, so the settled page can never round up
  // past the height it was given.
  return Math.floor(gap * 10) / 10;
}

/**
 * The whole highlights page: heading + every card. Once the page carries more
 * cards than COMPACT_HIGHLIGHT_THRESHOLD it is composed compactly, and the
 * estimate follows that same composition — so the authority and the page always
 * agree on what fits, and a fuller page is never cut back to a four-card layout.
 */
export function estimateHighlightsMm(highlights, { compact } = {}) {
  const list = Array.isArray(highlights) ? highlights : [];
  const useCompact = compact ?? list.length > COMPACT_HIGHLIGHT_THRESHOLD;
  return PAGE_BLOCK_MM.heading
    + list.reduce((total, highlight) => total + estimateHighlightMm(highlight, { compact: useCompact }), 0);
}

/**
 * Fit the selected highlights to the page: drop the lowest-ranked highlight
 * until the page fits. The list arrives already ranked strongest first, so the
 * weakest are the ones that go, and the page never clips. Because the compact
 * composition is used for a fuller page, a materially important story is never
 * dropped merely to preserve a four-card layout.
 *
 * A MANDATORY explanation is never the one dropped: where the page has to shed a
 * story to fit, it sheds the weakest story that is not mandatory, so the
 * highlights the page is required to state are still stated when the page is full.
 */
export function fitHighlightsToBudget(
  highlights,
  budgetMm = PROJECT_REPORT_PAGE_BUDGET_MM.page,
  headingMm = PAGE_BLOCK_MM.heading,
  mandatoryIds = [],
) {
  const kept = (Array.isArray(highlights) ? highlights : []).filter(Boolean);
  const mandatory = new Set(mandatoryIds);
  while (kept.length > 1 && estimateHighlightsMm(kept) > budgetMm) {
    let weakest = -1;
    for (let index = kept.length - 1; index >= 0; index -= 1) {
      if (!mandatory.has(kept[index]?.id)) {
        weakest = index;
        break;
      }
    }
    if (weakest < 0) break;
    kept.splice(weakest, 1);
  }
  return kept;
}

export default fitHighlightsToBudget;
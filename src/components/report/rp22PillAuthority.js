/**
 * rp22PillAuthority.js
 * --------------------
 * THE single presentation authority for a PRINTED RP22 performance pill.
 *
 * A pill is a principal visual element of Sound Proof: an achieved RP22 level
 * must be immediately recognisable and readable at normal A4 reading size, and
 * the same level must print at the same physical size on every page of every
 * report. That is only possible if one table states the printed pill's physical
 * geometry and type, and every consumer reads it.
 *
 * This authority states PHYSICAL millimetre geometry, not pixels, because the
 * issued document is a rasterised A4 page: a pixel box has no fixed physical
 * meaning, so a pill declared in pixels printed at different sizes depending on
 * the frame it happened to sit in.
 *
 * It changes no colour, no level, no grade and no engineering result. Colours
 * remain the approved RP22 grade tokens (rp22Colors.jsx); this module states
 * only the box, the type and the alignment.
 *
 * Reused by RP22GradingPill, which is the one pill renderer. No parallel
 * renderer and no second styling system exists.
 */

import {
  REPORT_FONT_HEADING,
  reportTypeSize,
} from '@/components/report/typography/reportTypography';

/** CSS pixels per millimetre at the capture's 96 dpi reference. */
export const CSS_PX_PER_MM = 96 / 25.4;

/** Millimetres as a CSS length. */
export const mm = (value) => `${value}mm`;

/**
 * The approved printed pill.
 *
 * The label is the approved performance-pill role (10 pt, uppercase): the pill
 * is made more prominent by its BOX, weight and contrast, never by enlarging
 * text beyond the approved hierarchy. Geometry is stated once here, so every
 * standard L1-L4 result pill prints at exactly this size.
 */
export const RP22_PILL_PRINT = Object.freeze({
  /**
   * Fixed printed width of a standard L1-L4 result pill.
   *
   * Taken from the approved baseline — the result badge in the detailed
   * technical parameter cards (38 x 28 px at 96 dpi = 10.0 x 7.4 mm) — and
   * raised by roughly a tenth in both directions so the pill reads at normal A4
   * reading size rather than only when zoomed. The rounded horizontal
   * proportion, the restrained appearance and the approved level colours are
   * unchanged.
   */
  widthMm: 11.2,
  /** Fixed printed height of every pill, including a longer label. */
  heightMm: 8.2,
  /** Horizontal padding inside the box (the height centres the label). */
  paddingXMm: 2,
  /** Corner radius of the rounded horizontal box. */
  radiusMm: 1.2,
  /** Border thickness. */
  borderMm: 0.4,
  /** Type: the approved pill family, size, weight, tracking and case. */
  fontFamily: REPORT_FONT_HEADING,
  fontSize: reportTypeSize('performancePill'),
  fontWeight: 700,
  letterSpacing: '0.04em',
  textAlign: 'center',
  textTransform: 'uppercase',
});

/** The standard levels a fixed-width pill is stated for. */
const STANDARD_LEVEL = /^L[1-4]$/;

/**
 * Whether a label is a standard achieved level, which takes the authority's
 * fixed printed width. A non-standard label ("N/A", "—", "FAIL") keeps the same
 * height, type and border but may grow wider so it is never clipped.
 */
export function isStandardLevelLabel(label) {
  return STANDARD_LEVEL.test(String(label || '').trim().toUpperCase());
}

/**
 * The complete printed box for one pill, in CSS units.
 *
 * @param {Object} params
 * @param {string} [params.label] the pill's rendered label
 * @param {string} [params.colour] the approved grade token's border colour
 * @returns {Object} style fragment
 */
export function rp22PrintPillStyle({ label, colour } = {}) {
  const authority = RP22_PILL_PRINT;
  const fixedWidth = isStandardLevelLabel(label);
  return {
    width: fixedWidth ? mm(authority.widthMm) : undefined,
    minWidth: mm(authority.widthMm),
    height: mm(authority.heightMm),
    padding: `0 ${mm(authority.paddingXMm)}`,
    borderRadius: mm(authority.radiusMm),
    border: colour ? `${mm(authority.borderMm)} solid ${colour}` : undefined,
    fontFamily: authority.fontFamily,
    fontSize: authority.fontSize,
    fontWeight: authority.fontWeight,
    letterSpacing: authority.letterSpacing,
    textAlign: authority.textAlign,
    textTransform: authority.textTransform,
    lineHeight: 1,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    boxSizing: 'border-box',
    whiteSpace: 'nowrap',
    verticalAlign: 'middle',
  };
}

export default RP22_PILL_PRINT;
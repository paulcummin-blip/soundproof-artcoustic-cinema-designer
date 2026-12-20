/**
 * RP22GradingPill.jsx — CANONICAL RP22 GRADING PILL
 * --------------------------------------------------
 * The single semantic grading-pill component for the entire Sound Proof app
 * and all report surfaces.  One component, one on-screen size standard and two
 * print-only sizes.
 *
 * Colours come exclusively from RP22_GRADE_TOKENS (rp22Colors.jsx).
 * Variants change ONLY dimensions, font size and padding — never colours or
 * semantic treatment.  L3 in the app looks like the same L3 in the report.
 *
 * THE ON-SCREEN STANDARD — every RP22 / RP23 level shown anywhere in Cinema
 * Designer (the Speakers-panel P12 pill, the RP23 Live Metrics pills in Screen
 * Configuration, seat HUD rows, parameter tiles and seat results) is the "app"
 * size.  It is the default: a caller that passes no variant, or the legacy
 * "compact" spelling, gets this standard, so an on-screen pill cannot drift to
 * a smaller size again.
 *
 * "printCompact" and "report" are PRINT-ONLY sizes, for dense report tables and
 * PDF output that must not grow.  A print surface must opt into one explicitly.
 *
 * Props:
 *   level    — 1-4 | "L1"-"L4" | 0 | "FAIL" | "SEAT" | "N/A" |
 *              "NOT CALCULATED" | "—" | "-" | undefined
 *   variant  — "printCompact" | "report"   (omit for the on-screen standard)
 *   compact  — legacy boolean; now resolves to the on-screen standard
 *   count    — optional number appended as ": N" (legacy)
 *   children — optional override label
 *   style    — optional inline style merge
 */

import { resolveGradeToken } from "@/components/utils/rp22Colors";
import { REPORT_FONT_HEADING, reportTypeSize } from "@/components/report/typography/reportTypography";

/**
 * Variants change size only. Each carries a FIXED height and a minimum width, so
 * every pill in a row is the same box and no label can drift high or low.
 * Vertical padding is zero: the height plus centred flex alignment places the
 * label, and box-sizing keeps the border inside the box.
 */
const VARIANT_SIZES = {
  // THE on-screen standard — the Speakers-panel P12 pill. Every RP22 / RP23
  // level rendered in Cinema Designer uses this exact box.
  app:          { height: 28, padding: "0 12px", fontSize: "13px", radius: "6px", minWidth: "44px", fontWeight: 600 },
  // Print-only sizes. No on-screen surface may select these.
  // Content-height line boxes preserve the report's existing screen layout.
  // PDF label ink is centred separately by centreCapturedRp22Labels: CSS
  // line-height cannot correct html2canvas's font-probe baseline error.
  //
  // REPORT-07B.4: a printed pill's LABEL takes the approved performance-pill
  // role (10pt) — the same physical size as the standard pill text everywhere
  // else in the report. The box metrics are unchanged, so a row of pills still
  // aligns; only the label is set at its approved size.
  printCompact: { height: 20, padding: "0 7px",  fontSize: reportTypeSize("performancePill"), radius: "5px", minWidth: "36px", fontWeight: 700, lineHeight: "18px" },
  report:       { height: 22, padding: "0 9px",  fontSize: reportTypeSize("performancePill"), radius: "4px", minWidth: "38px", fontWeight: 600, lineHeight: "20px" },
};

/**
 * Only the two PRINT sizes can be chosen explicitly. Everything else — no
 * variant, "app", the legacy "compact" spelling, or the legacy compact boolean
 * — resolves to the on-screen standard, so an app surface can never end up
 * with the smaller print box.
 */
function resolveVariant(variant) {
  if (variant === "printCompact" || variant === "report") return variant;
  return "app";
}

export default function RP22GradingPill({ level, variant, compact = false, count, children, style }) {
  // On-screen surfaces always resolve to the standard; only print surfaces opt
  // into one of the two print sizes.
  const resolvedVariant = resolveVariant(variant);
  const { token, label: baseLabel } = resolveGradeToken(level);
  const label = children ?? (count !== undefined ? `${baseLabel}: ${count}` : baseLabel);

  const size = VARIANT_SIZES[resolvedVariant] || VARIANT_SIZES.app;

  const styleBase = {
    border: `1px solid ${token.border}`,
    borderRadius: size.radius,
    padding: size.padding,
    height: size.height,
    boxSizing: "border-box",
    fontSize: size.fontSize,
    fontFamily: REPORT_FONT_HEADING,
    fontWeight: token.solid ? 700 : size.fontWeight,
    // Preserve the existing browser line boxes. The capture-only label marker
    // below allows PDF ink centring without changing these boxes or pagination.
    lineHeight: size.lineHeight ?? 1,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    textAlign: "center",
    verticalAlign: "middle",
    gap: 4,
    background: token.bg,
    color: token.text,
    whiteSpace: "nowrap",
    minWidth: size.minWidth,
    letterSpacing: "0.01em",
    ...style,
  };

  return <span data-rp22-capture-label="" style={styleBase}>{label}</span>;
}
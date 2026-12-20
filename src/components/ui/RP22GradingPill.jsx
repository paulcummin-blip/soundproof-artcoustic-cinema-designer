/**
 * RP22GradingPill.jsx — CANONICAL RP22 GRADING PILL
 * --------------------------------------------------
 * The single semantic grading-pill component for the entire Sound Proof app
 * and all report surfaces. One component, one on-screen standard and one
 * printed presentation.
 *
 * Colours come exclusively from RP22_GRADE_TOKENS (rp22Colors.jsx).
 * Variants change ONLY dimensions, font size and padding — never colours or
 * semantic treatment. L3 in the app looks like the same L3 in the report.
 *
 * THE ON-SCREEN STANDARD — every RP22 / RP23 level shown anywhere in Cinema
 * Designer (the Speakers-panel P12 pill, the RP23 Live Metrics pills in Screen
 * Configuration, seat HUD rows, parameter tiles and seat results) is the "app"
 * size. It is the default: a caller that passes no variant, or the legacy
 * "compact" spelling, gets this standard, so an on-screen pill cannot drift to
 * a smaller size again.
 *
 * THE PRINTED STANDARD — every pill in an issued document takes its physical
 * geometry and type from rp22PillAuthority.js, the one printed pill authority.
 * "print", and the two older spellings "printCompact" and "report", all resolve
 * to that ONE printed presentation, so a level prints at exactly the same
 * physical size on every page of every report, whatever variant a call site
 * still names. A print surface must opt in explicitly; no on-screen surface may
 * select it.
 *
 * Props:
 *   level    — 1-4 | "L1"-"L4" | 0 | "FAIL" | "SEAT" | "N/A" |
 *              "NOT CALCULATED" | "—" | "-" | undefined
 *   variant  — "print" | "printCompact" | "report"   (omit for the on-screen standard)
 *   compact  — legacy boolean; now resolves to the on-screen standard
 *   count    — optional number appended as ": N" (legacy)
 *   children — optional override label
 *   style    — optional inline style merge
 */

import { resolveGradeToken } from "@/components/utils/rp22Colors";
import { REPORT_FONT_HEADING } from "@/components/report/typography/reportTypography";
import {
  RP22_PILL_PRINT,
  rp22PrintPillStyle,
} from "@/components/report/rp22PillAuthority";

/**
 * THE on-screen standard — the Speakers-panel P12 pill. A FIXED height and a
 * minimum width, so every pill in a row is the same box and no label can drift
 * high or low. Vertical padding is zero: the height plus centred flex alignment
 * places the label, and box-sizing keeps the border inside the box.
 */
const APP_SIZE = Object.freeze({
  height: 28,
  padding: "0 12px",
  fontSize: "13px",
  radius: "6px",
  minWidth: "44px",
  fontWeight: 600,
  letterSpacing: "0.01em",
});

/** Every print spelling resolves to the one printed presentation. */
const PRINT_VARIANTS = new Set(["print", "printCompact", "report"]);

function resolveVariant(variant) {
  return PRINT_VARIANTS.has(variant) ? "print" : "app";
}

export default function RP22GradingPill({ level, variant, compact = false, count, children, style }) {
  const resolvedVariant = resolveVariant(variant);
  const { token, label: baseLabel } = resolveGradeToken(level);
  const label = children ?? (count !== undefined ? `${baseLabel}: ${count}` : baseLabel);
  const isPrint = resolvedVariant === "print";

  // Printed: the box, type and alignment come whole from the printed pill
  // authority. Only the approved grade colour and any caller spacing are added,
  // so no consumer can state a pill size of its own.
  const styleBase = isPrint
    ? {
        ...rp22PrintPillStyle({ label, colour: token.border }),
        fontWeight: token.solid ? 700 : RP22_PILL_PRINT.fontWeight,
        gap: 4,
        background: token.bg,
        color: token.text,
        ...style,
      }
    : {
        border: `1px solid ${token.border}`,
        borderRadius: APP_SIZE.radius,
        padding: APP_SIZE.padding,
        height: APP_SIZE.height,
        boxSizing: "border-box",
        fontSize: APP_SIZE.fontSize,
        fontFamily: REPORT_FONT_HEADING,
        fontWeight: token.solid ? 700 : APP_SIZE.fontWeight,
        // Preserve the existing browser line boxes. The capture-only label marker
        // below allows PDF ink centring without changing these boxes or pagination.
        lineHeight: 1,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        textAlign: "center",
        verticalAlign: "middle",
        gap: 4,
        background: token.bg,
        color: token.text,
        whiteSpace: "nowrap",
        minWidth: APP_SIZE.minWidth,
        letterSpacing: APP_SIZE.letterSpacing,
        ...style,
      };

  return <span data-rp22-capture-label="" style={styleBase}>{label}</span>;
}
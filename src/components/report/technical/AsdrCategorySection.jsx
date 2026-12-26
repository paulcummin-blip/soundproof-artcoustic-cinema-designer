/**
 * AsdrCategorySection.jsx
 * -----------------------
 * One RP22 / RP23 design-category block in the Technical Report: the category
 * name, followed by its Primary / Secondary seat-scoped floor results using the
 * standard RP22GradingPill / RP23 pills.
 *
 * Used by the RP22 Performance Summary page (TechnicalPerformanceSummary), the
 * page that answers "how does this cinema perform against RP22 / RP23?". These
 * floor results are RP22 / RP23 performance, not Artcoustic System Design
 * Rating scores, and they are never shown on the ASDR page.
 *
 * Pure presentation — consumes floor summaries from getCategoryFloorSummaries()
 * in designRatingPresentation (the SAME shared authority as the Room Designer
 * sidebar). No ASDR maths, no recalculation, no re-grading. No hover tooltips
 * in print; the detailed parameter section provides the full evidence.
 */
import React from "react";
import { getCategoryColour } from "./technicalParameterMeta";
import RP22GradingPill from "@/components/ui/RP22GradingPill";

import {
  REPORT_FONT_HEADING as FONT_HEADING,
  REPORT_FONT_BODY as FONT_BODY,
  reportTypeSize,
} from '@/components/report/typography/reportTypography';

const COLORS = {
  primary: "#213428",
  body: "#3E4349",
  secondary: "#625143",
  muted: "#9B9890",
  border: "#E6E4DD",
  fail: "#8B2E2E",
};

function levelNum(key) {
  return Number(String(key).replace("L", ""));
}

function ScopeLine({ scope, isPrimary, isScreen }) {
  const rowStyle = {
    display: "grid",
    gridTemplateColumns: "1fr auto",
    alignItems: "center",
    gap: "2px 4mm",
    padding: "1.8mm 0",
    borderTop: `1px solid ${COLORS.border}`,
  };

  if (!scope?.hasContribs) {
    return (
      <div style={rowStyle}>
        <span style={{ fontSize: reportTypeSize("tableHeading"), fontWeight: 600, color: COLORS.muted, letterSpacing: "0.06em", textTransform: "uppercase", fontFamily: FONT_BODY }}>
          {isPrimary ? "Primary Seats" : "Secondary Seats"}
        </span>
        <span style={{ fontSize: reportTypeSize("caption"), color: COLORS.muted, fontFamily: FONT_BODY }}>—</span>
      </div>
    );
  }

  // Screen / Viewing Geometry — RP23 pill only, no commentary.
  if (isScreen) {
    const lvl = scope.screenLevel;
    if (!lvl) {
      return (
        <div style={rowStyle}>
          <span style={{ fontSize: reportTypeSize("tableHeading"), fontWeight: 600, color: COLORS.muted, letterSpacing: "0.06em", textTransform: "uppercase", fontFamily: FONT_BODY }}>
            {isPrimary ? "Primary Seats" : "Secondary Seats"}
          </span>
          <span style={{ fontSize: reportTypeSize("caption"), color: COLORS.muted, fontFamily: FONT_BODY }}>—</span>
        </div>
      );
    }
    const isFail = lvl === "FAIL";
    const lead = isPrimary
      ? (isFail ? "Primary Seats FAIL" : "Primary Seats — no lower than")
      : (isFail ? "Secondary Seats FAIL" : "Secondary Seats — no lower than");
    const pillLabel = isFail ? "RP23 FAIL" : `RP23 L${levelNum(lvl)}`;
    return (
      <div style={rowStyle}>
        <span style={{ fontSize: reportTypeSize("tableHeading"), fontWeight: 600, color: COLORS.secondary, letterSpacing: "0.06em", textTransform: "uppercase", fontFamily: FONT_BODY }}>
          {lead}
        </span>
        <RP22GradingPill level={lvl} variant="printCompact">{pillLabel}</RP22GradingPill>
      </div>
    );
  }

  // RP22 performance categories — floor (lowest achieved level).
  const floor = scope.floorLevel;
  if (scope.hasFail || floor === "FAIL") {
    const lead = isPrimary ? "Primary Seats" : "Secondary Seats";
    return (
      <div style={rowStyle}>
        <span style={{ fontSize: reportTypeSize("tableHeading"), fontWeight: 600, color: COLORS.secondary, letterSpacing: "0.06em", textTransform: "uppercase", fontFamily: FONT_BODY }}>
          {lead}
        </span>
        <RP22GradingPill level="FAIL" variant="printCompact" />
      </div>
    );
  }

  const lead = isPrimary ? "Primary Seats — no lower than" : "Secondary Seats — no lower than";
  const pill = floor ? (
    <RP22GradingPill level={floor} variant="printCompact" />
  ) : (
    <span style={{ fontSize: reportTypeSize("caption"), color: COLORS.muted, fontFamily: FONT_BODY }}>—</span>
  );
  return (
    <div style={rowStyle}>
      <span style={{ fontSize: reportTypeSize("tableHeading"), fontWeight: 600, color: COLORS.secondary, letterSpacing: "0.06em", textTransform: "uppercase", fontFamily: FONT_BODY }}>
        {lead}
      </span>
      {pill}
    </div>
  );
}

/**
 * Props:
 *   label     — display label (e.g. "Spatial Resolution", "Screen / Viewing Geometry")
 *   primary   — category floor summary for Primary scope (from getCategoryFloorSummaries)
 *   secondary — category floor summary for Secondary scope (may be null)
 */
export default function AsdrCategorySection({ label, primary, secondary }) {
  const isScreen = primary?.isScreen || secondary?.isScreen;

  return (
    <div
      className="tech-asdr-category-section"
      style={{ marginBottom: "5mm", breakInside: "avoid", pageBreakInside: "avoid" }}
    >
      <div
        style={{
          fontSize: reportTypeSize("sectionHeading"),
          fontWeight: 700,
          color: getCategoryColour(label),
          letterSpacing: "0.08em",
          fontFamily: FONT_HEADING,
          textTransform: "uppercase",
          lineHeight: 1.2,
        }}
      >
        {label}
      </div>
      <div style={{ marginTop: "1mm" }}>
        <ScopeLine scope={primary} isPrimary={true} isScreen={isScreen} />
        {secondary?.hasContribs && (
          <ScopeLine scope={secondary} isPrimary={false} isScreen={isScreen} />
        )}
      </div>
    </div>
  );
}
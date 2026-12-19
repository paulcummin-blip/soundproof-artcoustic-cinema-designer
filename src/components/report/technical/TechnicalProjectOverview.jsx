/**
 * TechnicalProjectOverview.jsx
 * ---------------------------
 * Technical Report — Page 2: Project & System Overview.
 *
 * Presents project details, screen & viewing geometry, per-row viewing
 * geometry with rectangular RP23 level badges, and the loudspeaker system
 * configuration in a clean architectural layout using the Stage A design
 * language (#F1F0EE background, white cards, Futura PT Light headings,
 * Didact Gothic body, rectangular TechnicalLevelBadge).
 *
 * Presentation-only — does NOT modify any calculations, grading, or
 * parameter authority. All values are passed as props from live state.
 */

import React from "react";
import TechnicalLevelBadge from "./TechnicalLevelBadge";
import { activeLength } from "@/components/utils/activeLengthText";
import { statedProducts } from "@/components/report/reportProductsSelected";
import { buildOverviewContributions, CONTRIBUTION_NOTE } from "@/components/report/technical/productJustification/overviewContribution";
import { rp23LevelForAngleDeg } from "@/components/utils/viewingAngleUtils";
import { formatViewingAngle, roundViewingAngleDeg } from "@/components/report/viewingAngleDisplay";

import {
  REPORT_FONT_HEADING as FONT_HEADING,
  REPORT_FONT_BODY as FONT_BODY,
  reportSectionHeadingStyle,
  reportBodyStyle,
} from '@/components/report/typography/reportTypography';

const COLORS = {
  bg: "#F1F0EE",
  cardBg: "#FFFFFF",
  primary: "#213428",
  body: "#3E4349",
  secondary: "#625143",
  accent: "#4A230F",
  border: "#E6E4DD",
  borderStrong: "#D9D5CE",
  label: "#9B8E82",
};

/**
 * A stated date, in the words this report prints. Null when the report holds no
 * date at all: an identity field the report knows is never printed as a dash, so
 * a field with no value is left out of the card rather than shown as "—".
 */
function formatDateShort(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });
}

export default function TechnicalProjectOverview({
  projectDetails,
  exportDateLabel,
  exportSystemConfiguration,
  screenChoiceLabel,
  screenMetrics,
  rowCentralSeats,
  screenFrontPlaneM,
  screen,
  systemSummary,
  engineeringSummary = null,
}) {
  // REPORT-04: which published results each product group takes part in. Read
  // from the published snapshot; empty until a result is stated.
  const productGroups = [
    { key: "lcr", label: "LCR", models: systemSummary?.lcr },
    { key: "surrounds", label: "SURROUNDS", models: systemSummary?.surrounds },
    { key: "overheads", label: "OVERHEADS", models: systemSummary?.overheads },
    { key: "subs", label: "SUBWOOFERS", models: systemSummary?.subs },
    { key: "acousticTreatment", label: "ACOUSTIC TREATMENT", models: systemSummary?.acousticTreatment },
  ].filter(({ models }) => statedProducts(models).length > 0);
  const contributions = buildOverviewContributions({
    engineeringSummary,
    groups: productGroups.map(({ key }) => key),
  });
  const hasContributions = Object.keys(contributions).length > 0;

  // ── Compute per-row viewing geometry from live seat + screen data ──
  const screenY = Number.isFinite(screenFrontPlaneM) ? screenFrontPlaneM : 0;
  const scrW = screenMetrics?.viewWm || 0;
  const scrH = screenMetrics?.viewHm || 0;
  const scrBottom = Number(screen?.heightFromFloorM ?? 0.5);
  const scrTop = scrBottom + scrH;

  const rowGeometry = (rowCentralSeats || []).map((seat) => {
    const eyeY = seat.y;
    const rowNum = seat.rowNumber || 1;
    const defaultEarHeight = rowNum === 1 ? 1.2 : rowNum === 2 ? 1.5 : rowNum === 3 ? 1.8 : 1.2 + (rowNum - 1) * 0.3;
    const eyeZ = Number.isFinite(seat.z) && seat.z !== 1.2 ? seat.z : defaultEarHeight;
    const dist = Math.abs(eyeY - screenY);
    const hAngle = dist > 0 ? 2 * Math.atan((scrW / 2) / dist) * (180 / Math.PI) : 0;
    const vTop = dist > 0 ? Math.atan2(scrTop - eyeZ, dist) * (180 / Math.PI) : 0;
    const vBot = dist > 0 ? Math.atan2(scrBottom - eyeZ, dist) * (180 / Math.PI) : 0;
    const displayH = roundViewingAngleDeg(hAngle);
    return {
      rowNumber: rowNum,
      viewingDistanceM: dist,
      horizontalAngleDeg: displayH,
      verticalAngleDeg: vTop - vBot,
      rp23Level: rp23LevelForAngleDeg(hAngle),
    };
  });

  const fmtCm = (m) => (Number.isFinite(m) ? `${Math.round(m * 100)}` : "—");

  const cardStyle = {
    background: COLORS.cardBg,
    border: `1px solid ${COLORS.border}`,
    borderRadius: 6,
    padding: "6mm 8mm",
    marginBottom: "5mm",
    breakInside: "avoid",
    pageBreakInside: "avoid",
  };

  const sectionLabelStyle = reportSectionHeadingStyle("9pt", {
    fontWeight: 600,
    color: COLORS.secondary,
    marginBottom: "4mm",
  });

  return (
    <div
      className="tech-overview-page"
      data-print-flow="true"
      style={{
        background: COLORS.bg,
        minHeight: "268mm",
        padding: "8mm 10mm",
        boxSizing: "border-box",
        WebkitPrintColorAdjust: "exact",
        printColorAdjust: "exact",
        fontFamily: FONT_BODY,
        color: COLORS.body,
      }}
    >
      {/* ── Page heading ──
          Marked so the Technical Report's one section-heading rule sets the
          gap below it in the exported PDF as well as on screen. */}
      <div data-report-section-heading="true" data-print-heading="true" style={{ marginBottom: "6mm" }}>
        <div data-print-heading-title="true" style={reportSectionHeadingStyle("18pt", { color: COLORS.primary })}>
          PROJECT &amp; SYSTEM OVERVIEW
        </div>
        <div data-print-heading-subtitle="true" style={reportBodyStyle("10pt", { color: COLORS.secondary, marginTop: "2mm" })}>
          {exportSystemConfiguration ? `System Configuration · ${exportSystemConfiguration}` : null}
        </div>
      </div>

      {/* ── Project details card ── */}
      <div className="print-avoid-break" style={cardStyle}>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(4, 1fr)",
            gap: "6mm",
          }}
        >
          {[
            { label: "PROJECT", value: projectDetails?.name || null },
            { label: "CLIENT", value: projectDetails?.client_name || null },
            { label: "DATE", value: formatDateShort(projectDetails?.created_date) },
            // The report's own update timestamp, persisted with the frozen report
            // identity, so a known date is stated rather than dashed.
            { label: "LAST UPDATED", value: formatDateShort(projectDetails?.updated_date) },
          ].filter((item) => item.value).map((item) => (
            <div key={item.label}>
              <div
                style={{
                  fontSize: "7.5pt",
                  fontWeight: 600,
                  color: COLORS.secondary,
                  letterSpacing: "0.1em",
                  marginBottom: "2mm",
                  fontFamily: FONT_BODY,
                }}
              >
                {item.label}
              </div>
              <div
                style={{
                  fontSize: "11pt",
                  fontWeight: 600,
                  color: COLORS.primary,
                  fontFamily: FONT_HEADING,
                  lineHeight: 1.2,
                }}
              >
                {item.value}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── Screen & viewing geometry card ── */}
      <div className="print-avoid-break" style={cardStyle}>
        <div style={sectionLabelStyle}>SCREEN &amp; VIEWING GEOMETRY</div>
        <div
          style={{
            fontFamily: FONT_HEADING,
            fontSize: "22pt",
            fontWeight: 400,
            color: COLORS.primary,
            lineHeight: 1,
            marginBottom: "4mm",
          }}
        >
          {screenChoiceLabel || "—"}
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: "8mm",
          }}
        >
          <div>
            <div
              style={{
                fontSize: "7.5pt",
                fontWeight: 600,
                color: COLORS.label,
                letterSpacing: "0.08em",
                marginBottom: "1.5mm",
                fontFamily: FONT_BODY,
              }}
            >
              VIEWABLE
            </div>
            <div style={{ fontSize: "11pt", color: COLORS.body, fontFamily: FONT_BODY }}>
              {screenMetrics?.viewWm
                ? `${fmtCm(screenMetrics.viewWm)} × ${fmtCm(screenMetrics.viewHm)} cm`
                : "—"}
            </div>
          </div>
          <div>
            <div
              style={{
                fontSize: "7.5pt",
                fontWeight: 600,
                color: COLORS.label,
                letterSpacing: "0.08em",
                marginBottom: "1.5mm",
                fontFamily: FONT_BODY,
              }}
            >
              OVERALL
            </div>
            <div style={{ fontSize: "11pt", color: COLORS.body, fontFamily: FONT_BODY }}>
              {screenMetrics?.overallWm
                ? `${fmtCm(screenMetrics.overallWm)} × ${fmtCm(screenMetrics.overallHm)} cm`
                : "—"}
            </div>
          </div>
        </div>
      </div>

      {/* ── Viewing geometry by row ── */}
      {rowGeometry.length > 0 && (
        <div className="print-avoid-break" style={cardStyle}>
          <div style={sectionLabelStyle}>VIEWING GEOMETRY BY ROW</div>
          <div style={{ display: "flex", flexDirection: "column", gap: "3mm" }}>
            {rowGeometry.map((row, idx) => (
              <div
                key={row.rowNumber}
                style={{
                  display: "grid",
                  gridTemplateColumns: "18mm 1fr 1fr 1fr auto",
                  alignItems: "center",
                  gap: "4mm",
                  paddingBottom: idx < rowGeometry.length - 1 ? "3mm" : 0,
                  borderBottom:
                    idx < rowGeometry.length - 1 ? `1px solid ${COLORS.border}` : "none",
                }}
              >
                <div
                  style={{
                    fontSize: "10pt",
                    fontWeight: 600,
                    color: COLORS.primary,
                    fontFamily: FONT_HEADING,
                  }}
                >
                  ROW {row.rowNumber}
                </div>
                <div>
                  <div
                    style={{
                      fontSize: "7pt",
                      color: COLORS.label,
                      marginBottom: "0.5mm",
                      fontFamily: FONT_BODY,
                    }}
                  >
                    DISTANCE
                  </div>
                  <div style={{ fontSize: "10pt", color: COLORS.body, fontFamily: FONT_BODY }}>
                    {Number.isFinite(row.viewingDistanceM)
                      ? activeLength(row.viewingDistanceM)
                      : "—"}
                  </div>
                </div>
                <div>
                  <div
                    style={{
                      fontSize: "7pt",
                      color: COLORS.label,
                      marginBottom: "0.5mm",
                      fontFamily: FONT_BODY,
                    }}
                  >
                    HORIZONTAL
                  </div>
                  <div style={{ fontSize: "10pt", color: COLORS.body, fontFamily: FONT_BODY }}>
                    {Number.isFinite(row.horizontalAngleDeg)
                      ? `${row.horizontalAngleDeg}°`
                      : "—"}
                  </div>
                </div>
                <div>
                  <div
                    style={{
                      fontSize: "7pt",
                      color: COLORS.label,
                      marginBottom: "0.5mm",
                      fontFamily: FONT_BODY,
                    }}
                  >
                    VERTICAL
                  </div>
                  <div style={{ fontSize: "10pt", color: COLORS.body, fontFamily: FONT_BODY }}>
                    {formatViewingAngle(row.verticalAngleDeg)}
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "3mm" }}>
                  <span
                    style={{
                      fontSize: "7pt",
                      color: COLORS.label,
                      fontFamily: FONT_BODY,
                    }}
                  >
                    RP23
                  </span>
                  <TechnicalLevelBadge level={row.rp23Level} size="small" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── System configuration card ── */}
      <div className="print-avoid-break" style={{ ...cardStyle, marginBottom: 0 }}>
        <div style={sectionLabelStyle}>PRODUCTS SELECTED</div>
        <div style={{ display: "flex", flexDirection: "column", gap: "3mm" }}>
          {/* Only layers the design actually has are stated: a 5.1 system is not
              missing its overheads, so the row is omitted, never filled in. */}
          {productGroups.map(({ key, label, models }, i, arr) => (
            <div
              key={label}
              style={{
                display: "grid",
                gridTemplateColumns: "32mm 1fr",
                gap: "4mm",
                alignItems: "baseline",
                paddingBottom: i < arr.length - 1 ? "3mm" : 0,
                borderBottom: i < arr.length - 1 ? `1px solid ${COLORS.border}` : "none",
              }}
            >
              <div
                style={{
                  fontSize: "9pt",
                  fontWeight: 600,
                  color: COLORS.primary,
                  fontFamily: FONT_HEADING,
                  letterSpacing: "0.04em",
                }}
              >
                {label}
              </div>
              <div
                style={{
                  fontSize: "10pt",
                  color: COLORS.body,
                  fontFamily: FONT_BODY,
                  lineHeight: 1.3,
                }}
              >
                {statedProducts(models).join(", ")}
                {contributions[key] && (
                  <div
                    data-product-contribution={key}
                    style={{
                      fontSize: "8pt",
                      color: COLORS.secondary,
                      lineHeight: 1.3,
                      marginTop: "0.8mm",
                    }}
                  >
                    {contributions[key]}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
        {hasContributions && (
          <div
            data-product-contribution-note="true"
            style={{
              fontSize: "7.5pt",
              color: COLORS.label,
              fontFamily: FONT_BODY,
              lineHeight: 1.3,
              marginTop: "3mm",
            }}
          >
            {CONTRIBUTION_NOTE}
          </div>
        )}
      </div>
    </div>
  );
}
/**
 * PrintBassCapabilityContent
 * ---------------------------
 * Print/PDF content for Bass Performance Page 1 (P14/P18).
 *
 * REPORT-08E. The assessment is drawn by the shared presentation
 * (bassCapabilityPresentation), the same component the on-screen page renders,
 * so the issued page and the preview state the same figures, grades and
 * conditions in the same order and at the same emphasis.
 *
 * This file owns the printed page region only: the RP22 category heading, its
 * subtitle, the not-calculated state and the content region. It states no
 * figure, grade or threshold of its own, and it adds no closing commentary:
 * the assessment above already says what the system achieves.
 */

import React from "react";
import BassCapabilityAssessment from "../bassCapabilityPresentation";
import { isAssessedLevel } from "../visualReportSeatStyle";

import {
  REPORT_FONT_BODY as BODY_FONT,
} from '@/components/report/typography/reportTypography';
import {
  PROJECT_REPORT_SECTION,
  projectReportSectionHeading,
} from '@/components/report/projectReport/projectReportRegistry';

// The page's RP22 category heading. P14 is a Dynamic Range parameter — the
// detail page sits under Dynamic Range, never a category of its own. The heading
// is supplied by the composition authority; this default keeps the canonical
// category if the page is ever rendered on its own.
const DEFAULT_HEADING = projectReportSectionHeading(PROJECT_REPORT_SECTION.DYNAMIC_RANGE);

export default function PrintBassCapabilityContent({ bassPerformance, heading = DEFAULT_HEADING, commercialNarrative = null }) {
  if (!bassPerformance) return null;

  const { p14, p18 } = bassPerformance;
  const hasP14 = p14 && isAssessedLevel(p14.achievedLevel);
  const hasP18 = p18 && isAssessedLevel(p18.achievedLevel);

  if (!hasP14 && !hasP18) {
    return (
      <>
        <div className="client-report-print-heading">
          <h1 className="client-report-print-heading__title">{heading}</h1>
          <p className="client-report-print-heading__subtitle">RP22 Parameters 14 &amp; 18 — Output Capability and Low-Frequency Extension</p>
        </div>
        <div className="client-report-print-drawing client-report-print-drawing--flow" style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{
            fontSize: 16,
            color: "#8A8580",
            fontFamily: BODY_FONT,
            padding: "32px 24px",
            background: "#F5F4F1",
            borderRadius: 8,
            border: "1px solid #D9D5CE",
          }}>
            NOT CALCULATED
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="client-report-print-heading">
        <h1 className="client-report-print-heading__title">{heading}</h1>
        <p className="client-report-print-heading__subtitle">RP22 Parameters 14 &amp; 18 — Output Capability and Low-Frequency Extension</p>
      </div>
      {/* Both assessments run to the report's content width, so P14 and P18
          read as one coordinated pair rather than two centred blocks. */}
      <div
        className="client-report-print-drawing client-report-print-drawing--flow"
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "stretch",
          justifyContent: "flex-start",
          width: "100%",
          boxSizing: "border-box",
          padding: "10px 16px",
          fontFamily: BODY_FONT,
        }}
      >
        <BassCapabilityAssessment bassPerformance={bassPerformance} variant="print" />
      </div>
      {/* ADI-LANG-02: the accepted Subwoofer System section, printed with the
          assessment it explains. The issued page and the screen page carry the
          same text at the same place. */}
      {commercialNarrative ? (
        <div
          className="client-report-print-drawing client-report-print-drawing--flow"
          style={{
            fontFamily: BODY_FONT,
            fontSize: 10.5,
            lineHeight: 1.6,
            color: "#3E4349",
            width: "100%",
            boxSizing: "border-box",
            padding: "0 16px",
          }}
        >
          {commercialNarrative}
        </div>
      ) : null}
    </>
  );
}
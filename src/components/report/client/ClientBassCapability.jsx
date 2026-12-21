/**
 * ClientBassCapability
 * --------------------
 * Visual Report PAGE 1 — Bass Capability & Extension
 * (RP22 Parameters 14 & 18 — Output Capability and Low-Frequency Extension)
 *
 * REPORT-08E. The assessment itself is drawn by the shared presentation
 * (bassCapabilityPresentation), which the printed page renders too, so the
 * screen and the issued document cannot diverge.
 *
 * This file owns the on-screen card only: the page heading, its subtitle, the
 * not-calculated state and the card shell. No figure, grade or threshold is
 * produced here.
 */

import React from "react";
import BassCapabilityAssessment from "./bassCapabilityPresentation";
import { isAssessedLevel } from "./visualReportSeatStyle";

import {
  REPORT_FONT_HEADING as HEADING_FONT,
  REPORT_FONT_BODY as BODY_FONT,
} from '@/components/report/typography/reportTypography';
import {
  PROJECT_REPORT_SECTION,
  projectReportSectionHeading,
} from '@/components/report/projectReport/projectReportRegistry';

// The detailed P14/P18 page sits under the RP22 category P14 belongs to:
// Dynamic Range. The heading is supplied by the report's composition authority,
// so this page can never headline a category of its own. The default keeps the
// canonical category if the page is ever rendered on its own.
const DEFAULT_HEADING = projectReportSectionHeading(PROJECT_REPORT_SECTION.DYNAMIC_RANGE);

export default function ClientBassCapability({ bassPerformance, heading = DEFAULT_HEADING, commercialNarrative = null }) {
  if (!bassPerformance) return null;

  const { p14, p18 } = bassPerformance;

  // NOT CALCULATED guard — no assessed bass result at all
  const hasP14 = p14 && isAssessedLevel(p14.achievedLevel);
  const hasP18 = p18 && isAssessedLevel(p18.achievedLevel);
  if (!hasP14 && !hasP18) {
    return (
      <div style={{
        background: "#FFFFFF",
        borderRadius: 16,
        padding: "48px 40px",
        border: "1px solid #DCDBD6",
        boxShadow: "0 2px 12px rgba(0,0,0,0.06)",
        textAlign: "center",
      }}>
        <div style={{
          fontSize: 20,
          fontWeight: 600,
          color: "#213428",
          fontFamily: HEADING_FONT,
          marginBottom: 4,
        }}>
          {heading}
        </div>
        <div style={{
          fontSize: 12,
          color: "#625143",
          fontFamily: BODY_FONT,
          letterSpacing: "0.08em",
          textTransform: "uppercase",
          marginBottom: 32,
        }}>
          RP22 Parameters 14 &amp; 18 — Output Capability and Low-Frequency Extension
        </div>
        <div style={{
          fontSize: 16,
          color: "#8A8580",
          fontFamily: BODY_FONT,
          padding: "24px 16px",
          background: "#F5F4F1",
          borderRadius: 8,
          border: "1px solid #D9D5CE",
        }}>
          NOT CALCULATED
        </div>
      </div>
    );
  }

  return (
    <div style={{
      background: "#FFFFFF",
      borderRadius: 16,
      padding: "40px 40px",
      border: "1px solid #DCDBD6",
      boxShadow: "0 2px 12px rgba(0,0,0,0.06)",
      fontFamily: BODY_FONT,
    }}>
      {/* ── Heading hierarchy ── */}
      <h1 style={{
        margin: 0,
        fontSize: 34,
        fontWeight: 300,
        color: "#213428",
        letterSpacing: "0.01em",
        fontFamily: HEADING_FONT,
        textAlign: "center",
      }}>
        {heading}
      </h1>
      <p style={{
        margin: "6px 0 34px 0",
        fontSize: 12,
        color: "#625143",
        letterSpacing: "0.08em",
        textTransform: "uppercase",
        textAlign: "center",
        fontFamily: BODY_FONT,
      }}>
        RP22 Parameters 14 &amp; 18 — Output Capability and Low-Frequency Extension
      </p>

      <BassCapabilityAssessment bassPerformance={bassPerformance} variant="screen" />

      {/* ADI-LANG-02: the accepted Subwoofer System section, printed with the
          assessment it explains. It is the only commercial commentary on this
          page: where no narrative has been accepted, the page carries none. */}
      {commercialNarrative ? (
        <div style={{
          marginTop: 24,
          paddingTop: 20,
          borderTop: "1px solid #DCDBD6",
          fontFamily: BODY_FONT,
          fontSize: 13,
          lineHeight: 1.6,
          color: "#3E4349",
          textAlign: "left",
        }}>
          {commercialNarrative}
        </div>
      ) : null}
    </div>
  );
}
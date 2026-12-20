/**
 * Rp22SeatCoverageSentence
 * ------------------------
 * Presentational component for the shared RP22 seating-coverage summary
 * sentence. Renders the sentence produced by buildRp22SeatCoverageResult.
 *
 * Used by both the Technical Report and the Visual Report to ensure
 * identical wording and styling for the same project.
 *
 * Visually secondary to the main project title/result but clearly readable.
 * One line where possible, maximum two lines at normal report width.
 */

import React from "react";

import {
  REPORT_FONT_BODY as FONT_BODY,
  reportTypeSize,
} from '@/components/report/typography/reportTypography';

function renderSentenceWithBoldLevels(sentence) {
  return String(sentence)
    .split(/(Level [1-4])/g)
    .filter(Boolean)
    .map((part, index) =>
      /^Level [1-4]$/.test(part)
        ? <strong key={index} style={{ fontWeight: 700, color: "#1B1A1A" }}>{part}</strong>
        : <span key={index}>{part}</span>
    );
}

export default function Rp22SeatCoverageSentence({
  sentence,
  variant = "screen",
}) {
  if (!sentence) return null;

  const style =
    variant === "cover"
      ? {
          fontSize: reportTypeSize("body"),
          color: "#3E4349",
          fontFamily: FONT_BODY,
          lineHeight: 1.55,
          marginTop: "3mm",
        }
      : variant === "print"
        ? {
            fontSize: reportTypeSize("body"),
            color: "#3E4349",
            fontFamily: FONT_BODY,
            lineHeight: 1.5,
            marginTop: "3mm",
            marginBottom: "4mm",
            padding: "2.5mm 3.5mm",
            background: "#F8F8F7",
            borderRadius: "1.5mm",
            border: "0.5pt solid #E6E4DD",
          }
        : {
            fontSize: 13,
            color: "#3E4349",
            fontFamily: FONT_BODY,
            lineHeight: 1.5,
            marginTop: 12,
            marginBottom: 4,
            padding: "10px 14px",
            background: "#F8F8F7",
            borderRadius: 8,
            border: "1px solid #E6E4DD",
          };

  return (
    <div style={style} className="rp22-seat-coverage-sentence">
      {renderSentenceWithBoldLevels(sentence)}
    </div>
  );
}
// Stage1ComparisonTable.jsx
// ---------------------------------------------------------------------------
// One compact, aligned acoustic comparison shared by every Stage 1 layout.
// Whole-dB figures coloured by ABSOLUTE performance: Artcoustic green for very
// good, standard black for acceptable, muted red for outside the acceptable
// limits (see stage1ToneStyle). No overall winner, no ranking numbers.
// Presentation only: values come from each option's own qualification evidence.

import React from "react";
import { preferredComparisonQuantity } from "./stage1AssessmentSummary";
import { buildComparisonModel } from "./stage1ComparisonModel";
import { UNABLE_TEXT } from "./stage1QualificationDisplay";
import { PRESENTATION_LABEL } from "./stage1PresentationState";
import { TONE_TEXT } from "./stage1ToneStyle";

const MUTED = "text-[#8A7B6A]";
// Supporting (Secondary) figures sit quieter: smaller, lighter weight.
const NEUTRAL = TONE_TEXT.acceptable;

const LAYOUT_TITLES = { 1: "1 Subwoofer", 2: "2 Subwoofers", 4: "4 Subwoofers" };

// "primary": RSP and Primary criteria met; full-area performance can still improve.
const STATE_TEXT = {
  qualifies: { text: PRESENTATION_LABEL.recommended, cls: TONE_TEXT.excellent },
  primary: { text: PRESENTATION_LABEL.primary, cls: NEUTRAL },
  optimise: { text: PRESENTATION_LABEL.optimise, cls: TONE_TEXT.outside },
  unable: { text: PRESENTATION_LABEL.unable, cls: MUTED },
};

function MetricCell({ cell, supporting, preferred }) {
  const unavailable = cell.status === "unable" || cell.status === "none" || cell.status === "unrecorded";
  const tone = TONE_TEXT[cell.tone] || NEUTRAL;
  return (
    <td className={`px-4 py-4 align-top ${preferred ? "bg-[#F2F6F2]" : ""}`} title={cell.title || undefined}
      data-comparison-state={cell.status} data-comparison-tone={cell.tone || undefined}
      data-comparison-strongest={cell.strongest ? "true" : undefined}>
      {unavailable ? (
        <span className={`text-[12px] ${MUTED}`}>
          {cell.status === "none" ? "No secondary seats" : cell.status === "unrecorded" ? "Not in saved evidence" : UNABLE_TEXT}
        </span>
      ) : (
        <span className={`${supporting ? "text-[15px] font-normal" : "text-[22px] font-semibold"} leading-none ${tone}`}
          style={{ fontFamily: "Didact Gothic, sans-serif" }}>
          {cell.valueText}
        </span>
      )}
      {cell.note && <div className={`mt-1 text-[10px] leading-snug ${MUTED}`}>{cell.note}</div>}
    </td>
  );
}

export default function Stage1ComparisonTable({ options, seatingPositions, designPreferredKey }) {
  const model = buildComparisonModel(options, seatingPositions);
  if (!model.columns.length) return null;
  const preferred = preferredComparisonQuantity(model);
  const preferredKey = designPreferredKey !== undefined ? designPreferredKey : preferred == null ? null : model.columns.find(c => c.quantity === preferred)?.key;
  return (
    <div className="overflow-x-auto" data-stage1-comparison="true">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-[#E7E4DF]">
            <th className="px-4 pb-3 text-[11px] font-medium text-[#8A7B6A]" scope="col">
              <span className="sr-only">Acoustic metric</span>
            </th>
            {model.columns.map((c) => (
              <th key={c.key} scope="col" className={`px-4 py-3 text-[12px] font-semibold text-[#1B1A1A] ${c.key === preferredKey ? "bg-[#E6EFE7] text-[#213428]" : ""}`}>
                {options.find(o=>o?.evidenceKey===c.key)?.isCurrent && <span className="block text-[11px] text-[#3F6B52]">Your Current Design</span>}
                {LAYOUT_TITLES[c.quantity] || `${c.quantity} Subwoofers`}
                {options.some(o=>o?.isCurrent) && <span className="block font-normal text-[11px]">{options.find(o=>o?.evidenceKey===c.key)?.familyLabel}</span>}
                {c.key === preferredKey && <span className="block mt-1 text-[10px] font-medium text-[#3F6B52]">ADI recommendation</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {model.metrics.map((metric) => (
            <tr key={metric.id} className="border-b border-[#EFEDE8]" data-comparison-row={metric.id} data-comparison-emphasis={metric.emphasis}>
              <th scope="row" className={`px-4 ${metric.emphasis === "supporting" ? "py-3" : "py-4"} align-top text-left font-normal`}>
                <div className={metric.emphasis === "supporting" ? "text-[12px] text-[#6B6459]" : "text-[13px] font-medium text-[#1B1A1A]"}>{metric.label}</div>
                <div className="text-[10px] text-[#8A7B6A]">{metric.sub}</div>
              </th>
              {metric.cells.map((cell) => <MetricCell key={cell.columnKey} cell={cell} supporting={metric.emphasis === "supporting"} preferred={cell.columnKey === preferredKey} />)}
            </tr>
          ))}
          <tr data-comparison-row="qualification">
            <th scope="row" className="px-4 py-4 align-top text-left font-normal">
              <div className="text-[13px] text-[#1B1A1A]">Acoustic suitability</div>
              <div className="text-[10px] text-[#8A7B6A]">Artcoustic design advice</div>
            </th>
            {model.columns.map((c) => {
              const s = STATE_TEXT[c.state];
              return (
                <td key={c.key} className={`px-4 py-4 align-top text-[13px] font-medium ${s.cls} ${c.key === preferredKey ? "bg-[#F2F6F2]" : ""}`} data-qualification-state={c.state}>
                  {s.text}
                </td>
              );
            })}
          </tr>
        </tbody>
      </table>
    </div>
  );
}
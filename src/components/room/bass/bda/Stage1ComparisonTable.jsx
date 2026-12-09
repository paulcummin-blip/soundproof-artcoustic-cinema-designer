// Stage1ComparisonTable.jsx
// ---------------------------------------------------------------------------
// One compact, aligned acoustic comparison shared by every Stage 1 layout.
// Whole-dB figures; the strongest result in each metric is bold Artcoustic
// green (equal results are all highlighted). Criteria needing further
// optimisation read in muted amber. No overall winner, no ranking numbers.
// Presentation only: values come from each option's own qualification evidence.

import React from "react";
import { buildComparisonModel } from "./stage1ComparisonModel";
import { UNABLE_TEXT } from "./stage1QualificationDisplay";

const GREEN = "text-[#3F6B52]";
const AMBER = "text-[#9A6A1F]";
const NEUTRAL = "text-[#1B1A1A]";

const LAYOUT_TITLES = { 1: "1 Subwoofer", 2: "2 Subwoofers", 4: "4 Subwoofers" };

const STATE_TEXT = {
  qualifies: { text: "Qualifies", cls: NEUTRAL },
  optimise: { text: "Further optimisation required", cls: AMBER },
  unable: { text: UNABLE_TEXT, cls: AMBER },
};

function MetricCell({ cell }) {
  const failed = cell.status === "fail";
  const unavailable = cell.status === "unable" || cell.status === "none";
  const tone = failed ? AMBER : cell.strongest ? GREEN : NEUTRAL;
  return (
    <td className="px-4 py-3 align-top" title={cell.title || undefined}
      data-comparison-state={cell.status} data-comparison-strongest={cell.strongest ? "true" : undefined}>
      {unavailable ? (
        <span className={`text-[12px] ${cell.status === "unable" ? AMBER : "text-[#8A7B6A]"}`}>
          {cell.status === "none" ? "No secondary seats" : UNABLE_TEXT}
        </span>
      ) : (
        <span className={`text-[22px] leading-none ${tone} ${cell.strongest || failed ? "font-bold" : "font-normal"}`}
          style={{ fontFamily: "Didact Gothic, sans-serif" }}>
          {cell.valueText}
        </span>
      )}
      {cell.note && (
        <div className={`mt-1 text-[10px] leading-snug ${failed ? AMBER : "text-[#8A7B6A]"}`}>{cell.note}</div>
      )}
    </td>
  );
}

export default function Stage1ComparisonTable({ options, seatingPositions }) {
  const model = buildComparisonModel(options, seatingPositions);
  if (!model.columns.length) return null;
  return (
    <div className="overflow-x-auto" data-stage1-comparison="true">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-[#E7E4DF]">
            <th className="px-4 pb-2 text-[11px] font-medium text-[#8A7B6A]" scope="col">
              <span className="sr-only">Acoustic metric</span>
            </th>
            {model.columns.map((c) => (
              <th key={c.key} scope="col" className="px-4 pb-2 text-[12px] font-semibold text-[#1B1A1A]">
                {LAYOUT_TITLES[c.quantity] || `${c.quantity} Subwoofers`}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {model.metrics.map((metric) => (
            <tr key={metric.id} className="border-b border-[#EFEDE8]" data-comparison-row={metric.id}>
              <th scope="row" className="px-4 py-3 align-top text-left font-normal">
                <div className="text-[13px] text-[#1B1A1A]">{metric.label}</div>
                <div className="text-[10px] text-[#8A7B6A]">{metric.sub}</div>
              </th>
              {metric.cells.map((cell) => <MetricCell key={cell.columnKey} cell={cell} />)}
            </tr>
          ))}
          <tr data-comparison-row="qualification">
            <th scope="row" className="px-4 py-3 align-top text-left font-normal">
              <div className="text-[13px] text-[#1B1A1A]">Acoustic qualification</div>
              <div className="text-[10px] text-[#8A7B6A]">Artcoustic provisional criteria</div>
            </th>
            {model.columns.map((c) => {
              const s = STATE_TEXT[c.state];
              return (
                <td key={c.key} className={`px-4 py-3 align-top text-[13px] ${s.cls}`} data-qualification-state={c.state}>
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
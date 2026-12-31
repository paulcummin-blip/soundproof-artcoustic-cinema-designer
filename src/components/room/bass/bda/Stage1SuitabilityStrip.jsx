// Stage1SuitabilityStrip.jsx
// Detailed acoustic analysis, elements 1 and 3: acoustic suitability by
// arrangement. One aligned column per subwoofer quantity; actual whole-dB values
// with restrained bars and a tick at the provisional limit. Colours follow
// absolute performance (green very good, black acceptable, muted red outside the
// limits). Primary seat response quality (against the target) sits apart from
// seating consistency (against the RSP). Presentation only: the figures are the
// evidence the comparison table already shows.

import React from "react";
import Stage1MeterBar from "./Stage1MeterBar";
import { SUITABILITY_GROUPS } from "./stage1DetailedAnalysisModel";
import { UNABLE_TEXT } from "./stage1QualificationDisplay";
import { stage1InfoTooltipText } from "./stage1InfoTooltipText";
import { TONE_TEXT } from "./stage1ToneStyle";

const LAYOUT_TITLES = { 1: "1 Subwoofer", 2: "2 Subwoofers", 4: "4 Subwoofers" };
const DOT = { qualifies: "#3F6B52", primary: "#1B1A1A", optimise: "#9C4A42", unable: "#A89B8A" };
const BAR_TONE = { excellent: "good", acceptable: "acceptable", outside: "improve" };

function Cell({ cell, measure, max }) {
  if (["unable", "none", "unrecorded"].includes(cell.status)) {
    const text = cell.status === "none" ? "No secondary seats" : cell.status === "unrecorded" ? "Not in saved evidence" : UNABLE_TEXT;
    return <div className="text-[11px] text-[#8A7B6A]">{text}</div>;
  }
  return (
    <div title={cell.title || undefined} data-suitability-state={cell.status} data-suitability-tone={cell.tone || undefined}>
      <div className="flex items-baseline gap-1.5">
        <span className={`text-[15px] font-semibold leading-none ${TONE_TEXT[cell.tone] || TONE_TEXT.acceptable}`} style={{ fontFamily: "Didact Gothic, sans-serif" }}>
          {cell.valueText}
        </span>
        {cell.hz && <span className="text-[10px] text-[#8A7B6A]">{cell.hz}</span>}
      </div>
      <Stage1MeterBar value={cell.wholeDb || 0} max={max} limit={measure.limit} tone={BAR_TONE[cell.tone] || "neutral"} />
      {cell.note && <div className="mt-0.5 text-[10px] leading-snug text-[#8A7B6A]">{cell.note}</div>}
    </div>
  );
}

export default function Stage1SuitabilityStrip({ model }) {
  if (!model.columns.length) return null;
  const grid = { gridTemplateColumns: `minmax(150px,1.1fr) repeat(${model.columns.length}, minmax(120px,1fr))` };
  return (
    <div data-stage1-suitability="true" className="overflow-x-auto">
      <div className="mb-3 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#8A7B6A]">
        Placement-stage assessment · 20–120 Hz
        <span className="cursor-help rounded-full border border-[#C1B6AD] px-1 text-[9px] normal-case tracking-normal" title={stage1InfoTooltipText()}>i</span>
      </div>
      <div className="grid items-start gap-x-6 gap-y-4" style={grid}>
        <div />
        {model.columns.map((c) => (
          <div key={c.key} data-suitability-column={c.quantity}>
            <div className="text-[12px] font-semibold text-[#1B1A1A]">{LAYOUT_TITLES[c.quantity] || `${c.quantity} Subwoofers`}</div>
            {c.placement && <div className="text-[11px] text-muted-foreground">{c.starting ? "Starting layout · " : ""}{c.placement}</div>}
            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#3E4349]">
              <span className="inline-block h-2 w-2 rounded-full" style={{ background: DOT[c.state] }} />{c.label}
            </div>
          </div>
        ))}
        {SUITABILITY_GROUPS.map((group) => {
          const rows = model.measures.filter((m) => m.group === group.id);
          if (!rows.length) return null;
          return (
            <React.Fragment key={group.id}>
              <div className="col-span-full border-t border-[#EFEDE8] pt-3 text-[10px] font-medium text-[#8A7B6A]">{group.label}</div>
              {rows.map((m) => (
                <React.Fragment key={m.id}>
                  <div data-suitability-row={m.id}>
                    <div className={m.emphasis === "supporting" ? "text-[12px] text-[#6B6459]" : "text-[12px] font-medium text-[#1B1A1A]"}>{m.label}</div>
                    <div className="text-[10px] text-[#8A7B6A]">{m.sub}</div>
                  </div>
                  {m.cells.map((cell) => <Cell key={cell.columnKey} cell={cell} measure={m} max={model.max} />)}
                </React.Fragment>
              ))}
            </React.Fragment>
          );
        })}
      </div>
      <div className="mt-3 text-[10px] text-[#8A7B6A]">Bars show the recorded dB values. Ticks mark the applicable placement-stage criteria.</div>
    </div>
  );
}
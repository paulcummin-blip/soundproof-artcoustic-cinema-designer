// Stage1ScreeningComparison.jsx
// Detailed acoustic analysis, element 2: the 20-80 Hz screening context compared
// across arrangements. Actual dB values with restrained bars (lower is better;
// the strongest reading in each row is green). Primary seats with severe nulls are
// shown as a seat count, not a graphic score. Presentation only.

import React from "react";
import Stage1MeterBar from "./Stage1MeterBar";
import { UNABLE_TEXT } from "./stage1QualificationDisplay";

const LAYOUT_TITLES = { 1: "1 Subwoofer", 2: "2 Subwoofers", 4: "4 Subwoofers" };

function SeatDots({ entry }) {
  if (!entry) return <div className="text-[11px] text-[#8A7B6A]">{UNABLE_TEXT}</div>;
  const seats = entry.seats != null ? entry.seats : entry.count;
  return (
    <div className="flex items-center gap-1.5">
      <span className="flex gap-0.5" aria-hidden="true">
        {Array.from({ length: Math.min(seats, 12) }, (_, i) => (
          <span key={i} className={`h-2 w-2 rounded-sm ${i < entry.count ? "bg-[#B8863B]" : "bg-[#DCDBD6]"}`} />
        ))}
      </span>
      <span className="text-[12px] text-[#1B1A1A]">{entry.count} / {seats} seats</span>
    </div>
  );
}

export default function Stage1ScreeningComparison({ model }) {
  if (!model.measures.length && !model.severe) return null;
  const grid = { gridTemplateColumns: `minmax(150px,1.1fr) repeat(${model.columns.length}, minmax(120px,1fr))` };
  return (
    <div data-stage1-screening-context="true" className="overflow-x-auto">
      <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#8A7B6A]">Screening context · 20–80 Hz</div>
      <div className="grid items-start gap-x-6 gap-y-2.5" style={grid}>
        <div />
        {model.columns.map((c) => (
          <div key={c.key} className="text-[11px] font-semibold text-[#1B1A1A]">{LAYOUT_TITLES[c.quantity] || `${c.quantity} Subwoofers`}</div>
        ))}
        {model.measures.map((m) => (
          <React.Fragment key={m.id}>
            <div className="text-[12px] text-[#625143]" data-screening-row={m.id}>{m.label}</div>
            {m.cells.map((cell, i) => (
              cell ? (
                <div key={model.columns[i].key}>
                  <div className="flex items-baseline gap-1.5">
                    <span className={`text-[13px] ${cell.strongest ? "font-bold text-[#3F6B52]" : "text-[#1B1A1A]"}`}>{cell.text}</span>
                    {cell.hz && <span className="text-[10px] text-[#8A7B6A]">{cell.hz}</span>}
                  </div>
                  <Stage1MeterBar value={cell.value} max={m.max} tone={cell.strongest ? "good" : "neutral"} />
                </div>
              ) : <div key={model.columns[i].key} className="text-[11px] text-[#8A7B6A]">{UNABLE_TEXT}</div>
            ))}
          </React.Fragment>
        ))}
        {model.severe && (
          <>
            <div className="text-[12px] text-[#625143]" data-screening-row="severe">Primary seats flagged in discovery screening</div>
            {model.severe.map((entry, i) => <SeatDots key={model.columns[i].key} entry={entry} />)}
          </>
        )}
      </div>
    </div>
  );
}
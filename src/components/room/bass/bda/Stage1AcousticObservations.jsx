// Stage1AcousticObservations.jsx
// Detailed acoustic analysis: what the evidence says about the response, the
// cancellations and the seating, one aligned column per arrangement. Every
// frequency is shown with its dB deviation and a plain verdict. Presentation only.

import React from "react";
import Stage1MeterBar from "./Stage1MeterBar";
import { OBSERVATION_GROUPS, buildObservationsModel } from "./stage1ObservationsModel";

const LAYOUT_TITLES = { 1: "1 Subwoofer", 2: "2 Subwoofers", 4: "4 Subwoofers" };
const TONE = { good: "good", improve: "improve", neutral: "neutral" };

function Cell({ cell, max }) {
  if (cell.kind === "text") {
    return <div className={`text-[11px] ${cell.muted ? "text-[#8A7B6A]" : "text-[#8A7B6A]"}`}>{cell.text}</div>;
  }
  return (
    <div data-observation-verdict={cell.verdict}>
      <div className="flex items-baseline gap-1.5">
        <span className="text-[15px] leading-none text-[#1B1A1A]" style={{ fontFamily: "Didact Gothic, sans-serif" }}>{cell.valueText}</span>
        {cell.hz && <span className="text-[10px] text-[#8A7B6A]">{cell.hz}</span>}
      </div>
      <Stage1MeterBar value={cell.wholeDb} max={max} limit={cell.limit} tone={TONE[cell.verdict]} />
      {cell.label && (
        <div className={`mt-0.5 text-[10px] ${cell.verdict === "improve" ? "text-[#9A6A1F]" : "text-[#8A7B6A]"}`}>{cell.label}</div>
      )}
    </div>
  );
}

export default function Stage1AcousticObservations({ suitability, screening }) {
  if (!suitability?.columns?.length) return null;
  const model = buildObservationsModel(suitability, screening);
  if (!model.rows.length) return null;
  const grid = { gridTemplateColumns: `minmax(150px,1.1fr) repeat(${model.columns.length}, minmax(120px,1fr))` };
  return (
    <div data-stage1-observations="true" className="overflow-x-auto">
      <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#8A7B6A]">Acoustic observations</div>
      <div className="grid items-start gap-x-6 gap-y-3" style={grid}>
        <div />
        {model.columns.map((c) => (
          <div key={c.key} className="text-[12px] font-semibold text-[#1B1A1A]">{LAYOUT_TITLES[c.quantity] || `${c.quantity} Subwoofers`}</div>
        ))}
        {OBSERVATION_GROUPS.map((group) => {
          const rows = model.rows.filter((r) => r.group === group.id);
          if (!rows.length) return null;
          return (
            <React.Fragment key={group.id}>
              <div className="col-span-full border-t border-[#EFEDE8] pt-2 text-[10px] font-medium text-[#8A7B6A]">{group.label}</div>
              {rows.map((r) => (
                <React.Fragment key={r.id}>
                  <div data-observation-row={r.id}>
                    <div className="text-[12px] font-medium text-[#1B1A1A]">{r.label}</div>
                    <div className="text-[10px] text-[#8A7B6A]">{r.sub}</div>
                  </div>
                  {r.cells.map((cell, i) => <Cell key={model.columns[i].key} cell={cell} max={model.max} />)}
                </React.Fragment>
              ))}
            </React.Fragment>
          );
        })}
      </div>
      <div className="mt-2 text-[10px] text-[#8A7B6A]">Each figure is the deviation in dB at the frequency shown; the tick marks the existing design limit.</div>
    </div>
  );
}
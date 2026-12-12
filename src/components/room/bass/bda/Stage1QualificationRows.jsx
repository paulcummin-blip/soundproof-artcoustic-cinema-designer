// Stage1QualificationRows.jsx
// ADI-03B: the qualification metrics that decide a Stage 1 verdict (same rows,
// units and 20–120 Hz bandwidth for every arrangement). Shown in the shared
// detailed analysis, with limits and the frequency that sets each value.

import React from "react";
import { buildEvidenceRows } from "./stage1QualificationDisplay";

const VALUE_CLASS = {
  pass: "text-[#213428]",
  fail: "text-[#9A6A1F]",
  unable: "text-[#9A6A1F]",
  none: "text-[#8A7B6A]",
};

function Row({ row }) {
  return (
    <div data-qualification-row={row.id} data-qualification-state={row.status} className="text-[11px] leading-tight">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[#625143]">{row.label}</span>
        <span className={`font-semibold ${VALUE_CLASS[row.status] || VALUE_CLASS.none}`}>
          {row.valueText}{row.hzText ? <span className="font-normal text-[#8A7B6A]"> {row.hzText}</span> : null}
        </span>
      </div>
      {(row.limitText || row.detail) && (
        <div className="mt-px flex items-baseline justify-between gap-2 text-[10px] text-[#8A7B6A]">
          <span>{row.limitText}</span>
          {row.status === "fail" && <span className="font-semibold text-[#9A6A1F]">Exceeds limit</span>}
        </div>
      )}
      {row.detail && (
        <div className={`text-[10px] ${row.status === "fail" ? "text-[#9A6A1F]" : "text-[#8A7B6A]"}`}>{row.detail}</div>
      )}
    </div>
  );
}

export default function Stage1QualificationRows({ recommendation }) {
  const rows = buildEvidenceRows(recommendation);
  return (
    <div className="space-y-1.5" data-stage1-qualification-rows="true">
      <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#8A7B6A]">
        Qualification criteria · 20–120 Hz
      </div>
      {rows.map((row) => <Row key={row.id} row={row} />)}
    </div>
  );
}
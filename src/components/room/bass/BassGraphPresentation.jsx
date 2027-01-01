import React from "react";
import { BASS_GRAPH_VIEWS } from "./bassGraphPresentation";
import { formatSeatPillLabel } from "@/components/utils/seatLabel";

const button = (active, pill = false) => ({
  border: pill ? "1px solid #DCDBD6" : "none", borderRadius: pill ? 999 : 7,
  padding: pill ? "8px 16px" : "8px 14px", fontSize: 14, fontWeight: 600,
  color: active && pill ? "#fff" : "#213428",
  background: active ? (pill ? "#213428" : "white") : (pill ? "white" : "transparent"),
  boxShadow: active && !pill ? "0 1px 4px #00000012" : undefined,
  cursor: "pointer", whiteSpace: "nowrap",
});
const segmented = { display: "flex", flexWrap: "wrap", gap: 3, background: "#F1F0EE", borderRadius: 10, padding: 4 };
const wrap = { display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" };
export function BassGraphViewControls({ seats, ids, rspPosition, all, onRsp, onAll, onSeat, view, onView, position }) {
  return <div className="rounded-xl border border-[#DCDBD6] p-4 mb-4 space-y-3">
    <div style={wrap}><span className="text-sm text-[#625143] mr-1">Listening position</span>
      {rspPosition && <button type="button" aria-pressed={ids.includes("rsp")} style={button(ids.includes("rsp"), true)} onClick={onRsp}>RSP</button>}
      {seats.length > 1 && <button type="button" aria-pressed={all} style={button(all, true)} onClick={onAll}>All seats</button>}
      {seats.map(s => { const id = s.id || `${s.x}-${s.y}`; const active = !all && ids.includes(id);
        return <button type="button" key={id} aria-pressed={active} style={button(active, true)} onClick={() => onSeat(id)}>{formatSeatPillLabel(id)}</button>;
      })}
    </div>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div role="group" aria-label="Bass graph view" style={segmented}>{BASS_GRAPH_VIEWS.map(v =>
        <button type="button" key={v.id} style={button(view === v.id)} aria-pressed={view === v.id} onClick={() => onView(v.id)}>{v.label}</button>
      )}</div>
      <span className="text-sm text-[#625143]">{position}</span>
    </div>
  </div>;
}
export function BassGraphViewHeading({ presentation, compare, onCompare, technical, isRoom }) {
  const title = BASS_GRAPH_VIEWS.find(v => v.id === presentation.metric)?.label;
  return <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
    <div><h3 className="text-xl font-bold text-[#213428]">{isRoom ? "Room response preview" : technical ? "Technical graph" : title + " · " + presentation.position}</h3>
      <p className="text-sm text-[#625143]">{isRoom ? "Normalised relative level · calculated results shown when current" : "Predicted absolute SPL" + (!technical && presentation.metric === "p19" ? (compare ? " · before and after calibration" : " · after calibration") : "")}</p>
    </div>
    {!technical && !isRoom && presentation.metric === "p19" && <div role="group" aria-label="Calibration comparison" style={segmented}>
      <button type="button" aria-pressed={!compare} style={button(!compare)} onClick={() => onCompare(false)}>After calibration</button>
      <button type="button" aria-pressed={compare} style={button(compare)} onClick={() => onCompare(true)}>Compare before / after</button>
    </div>}
  </div>;
}
export function BassGraphLegend({ series }) {
  return <div className="flex flex-wrap gap-x-5 gap-y-2 mb-2 text-sm text-[#3E4349]" aria-label="Graph legend">
    {series.map(s => <span key={s.id} className="inline-flex items-center gap-2">
      <svg width="30" height="10" aria-hidden="true"><line x1="0" y1="5" x2="30" y2="5" stroke={s.color} strokeWidth={s.strokeWidth || 2} strokeDasharray={s.strokeDasharray || undefined}/></svg>
      {s.label}
    </span>)}
  </div>;
}
export function BassGraphViewSummary({ presentation }) {
  return <div className="border-t border-[#ECEAE5] mt-2 pt-3 text-sm text-[#3E4349] space-y-2">
    {!!presentation.summary.length && <div className="flex flex-wrap gap-x-5 gap-y-1 font-semibold text-[#213428]">{presentation.summary.map(line => <span key={line}>{line}</span>)}</div>}
    <p>{presentation.description}</p>
  </div>;
}


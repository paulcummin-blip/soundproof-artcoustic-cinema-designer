import React from "react";
import { formatP18MarkerLabel } from "@/components/room/bass/rp22GraphMarkers";
import { formatP20MarkerLabel } from "@/components/room/bass/p20DisplayAuthority";

const finite = (value) => value !== null && value !== "" && Number.isFinite(Number(value));

const MarkerItem = ({ color, dash, children }) => (
  <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
    <svg width="24" height="8" aria-hidden="true" style={{ flexShrink: 0 }}>
      <line
        x1="0"
        y1="4"
        x2="24"
        y2="4"
        stroke={color}
        strokeWidth="1.5"
        strokeDasharray={dash}
      />
    </svg>
    <span>{children}</span>
  </div>
);

export default function Rp22GraphMarkerKey({ markers, wholeFrequencies = false }) {
  const hasP18 = finite(markers?.p18FrequencyHz);
  const hasBand = finite(markers?.p19StartHz) && finite(markers?.p19EndHz);
  const hasP19Worst = finite(markers?.p19WorstFrequencyHz);
  const hasP20Worst = finite(markers?.p20WorstFrequencyHz);
  const hasP20Selected = finite(markers?.p20SelectedSeatFrequencyHz);
  if (!hasP18 && !hasBand && !hasP19Worst && !hasP20Worst && !hasP20Selected) return null;

  return (
    <div
      role="note"
      aria-label="RP22 graph markers"
      style={{
        display: "flex",
        alignItems: "center",
        flexWrap: "wrap",
        gap: "6px 16px",
        margin: "2px 0 6px",
        padding: "6px 10px",
        borderRadius: 6,
        border: "1px solid #E5E7EB",
        background: "#FFFFFF",
        color: "#475569",
        fontFamily: "monospace",
        fontSize: 9,
      }}
    >
      <strong style={{ color: "#1B1A1A" }}>RP22 markers</strong>
      {hasP18 && (() => {
        const p18Label = formatP18MarkerLabel(markers);
        return (
          <>
            <MarkerItem color="#2563EB" dash="5 4">
              {wholeFrequencies ? p18Label.short.replace(/(\d+)\.\d+(?= Hz)/g, "$1") : p18Label.short}
            </MarkerItem>
            {p18Label.detail && (
              <span style={{ color: "#64748B" }}>
                {wholeFrequencies ? p18Label.detail.replace(/(\d+)\.\d+(?= Hz)/g, "$1") : p18Label.detail}
              </span>
            )}
          </>
        );
      })()}
      {hasBand && (
        <span>
          P19 / P20 assessment band · {Math.round(Number(markers.p19StartHz))}–{Math.round(Number(markers.p19EndHz))} Hz
        </span>
      )}
      {hasP19Worst && (
        <MarkerItem color="#B45309" dash="3 4">
          P19 limiting frequency · {Number(markers.p19WorstFrequencyHz).toFixed(0)} Hz (RSP)
        </MarkerItem>
      )}
      {hasP20Worst && (
        <MarkerItem color="#7C3AED" dash="3 4">
          {formatP20MarkerLabel(markers?.p20WorstDisplay, { prefix: "P20 official worst" })
            || `P20 official worst${markers.p20WorstSeatId ? ` · ${markers.p20WorstSeatId}` : ""} · ${Number(markers.p20WorstFrequencyHz).toFixed(0)} Hz`}
        </MarkerItem>
      )}
      {hasP20Selected && (
        <MarkerItem color="#B45309" dash="2 4">
          {formatP20MarkerLabel(markers?.p20SelectedSeatDisplay, { prefix: "P20 selected seat (detail)" })
            || `P20 selected seat (detail) · ${Number(markers.p20SelectedSeatFrequencyHz).toFixed(0)} Hz`}
        </MarkerItem>
      )}
    </div>
  );
}
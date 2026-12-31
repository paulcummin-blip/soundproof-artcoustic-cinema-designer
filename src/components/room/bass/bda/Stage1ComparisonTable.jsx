// Stage1ComparisonTable.jsx
// ---------------------------------------------------------------------------
// One compact, aligned acoustic comparison shared by every Stage 1 layout.
// Presentation only: values come from each option's own qualification evidence.

import React from "react";
import { buildComparisonModel } from "./stage1ComparisonModel";
import { UNABLE_TEXT } from "./stage1QualificationDisplay";
import { layoutPlacementLabel } from "./stage1LayoutCardCopy";

const MUTED = "text-muted-foreground";
const LAYOUT_TITLES = { 1: "1 Subwoofer", 2: "2 Subwoofers", 4: "4 Subwoofers" };

function MetricCell({ cell }) {
  const unavailable = ["unable", "none", "unrecorded"].includes(cell.status);
  return (
    <td className="px-4 py-3 align-top" title={[cell.title, cell.note].filter(Boolean).join(" · ") || undefined}
      data-comparison-state={cell.status} data-comparison-tone={cell.tone || undefined}
      data-comparison-strongest={cell.strongest ? "true" : undefined}>
      {unavailable ? (
        <span className={`text-[12px] ${MUTED}`}>
          {cell.status === "none" ? "No secondary seats" : cell.status === "unrecorded" ? "Not in saved evidence" : UNABLE_TEXT}
        </span>
      ) : (
        <span className={`text-[14px] tabular-nums ${cell.strongest ? "font-semibold text-[color:var(--brand-green)]" : "text-foreground"}`}>
          {cell.valueText}{cell.strongest && <span className="sr-only"> (strongest displayed result)</span>}
        </span>
      )}

    </td>
  );
}

export default function Stage1ComparisonTable({ options, seatingPositions, roomDims }) {
  const model = buildComparisonModel(options, seatingPositions);
  if (!model.columns.length) return null;
  return (
    <div className="overflow-x-auto" data-stage1-comparison="true">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-[#E7E4DF]">
            <th className="px-4 pb-3 text-[11px] font-medium text-[#8A7B6A]" scope="col">
              <span className="sr-only">Acoustic metric</span>
            </th>
            {model.columns.map((c) => {
              const option = options.find((o) => o?.evidenceKey === c.key);
              return (
                <th key={c.key} scope="col" className="px-4 py-3 align-top text-[12px] font-semibold text-foreground">
                  {LAYOUT_TITLES[c.quantity] || `${c.quantity} Subwoofers`}
                  {option && <span className="block text-[11px] font-normal text-muted-foreground">
                    {option?.isCurrent && "Starting layout · "}
                    {layoutPlacementLabel(option?.familyLabel, option, roomDims)}
                  </span>}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {model.metrics.map((metric) => (
            <tr key={metric.id} className="border-b border-[#EFEDE8]" data-comparison-row={metric.id} data-comparison-emphasis={metric.emphasis}>
              <th scope="row" className={`px-4 ${metric.emphasis === "supporting" ? "py-3" : "py-4"} align-top text-left font-normal`}>
                <div className={metric.emphasis === "supporting" ? "text-[12px] text-[#6B6459]" : "text-[13px] font-medium text-[#1B1A1A]"}>{metric.label}</div>
                <div className="text-[10px] text-[#8A7B6A]">{metric.sub}</div>
              </th>
              {metric.cells.map((cell) => <MetricCell key={cell.columnKey} cell={cell} />)}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-[11px] text-muted-foreground">Predicted placement-stage response, not final calibrated performance.</p>
    </div>
  );
}
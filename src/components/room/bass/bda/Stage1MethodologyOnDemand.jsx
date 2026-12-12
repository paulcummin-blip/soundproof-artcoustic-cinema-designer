// Stage1MethodologyOnDemand.jsx
// Detailed acoustic analysis, element 5: everything technical, available on
// demand and collapsed by default. Limiting frequencies, room-specific notes, the
// graph legend and the exact qualification criteria (the methodology). In
// Engineering Mode it also shows each arrangement's exact qualification
// statement and rows. Nothing is removed from the evidence; it is only tucked away.

import React from "react";
import Stage1CriteriaNote from "./Stage1CriteriaNote";
import Stage1GraphLegend from "./Stage1GraphLegend";
import Stage1MethodologySummary from "./Stage1MethodologySummary";
import Stage1RoomNotes from "./Stage1RoomNotes";
import Stage1QualificationRows from "./Stage1QualificationRows";
import { useEngineeringMode } from "@/components/state/useEngineeringMode";
import { buildVerdictSummary, buildRankingText } from "./stage1QualificationDisplay";
import { preferenceDetailLines } from "./stage1PreferenceExplanation";

const LAYOUT_TITLES = { 1: "1 Subwoofer", 2: "2 Subwoofers", 4: "4 Subwoofers" };

function Section({ title, children, testId }) {
  return (
    <details className="group rounded-md border border-[#EFEDE8] px-3 py-2" data-stage1-on-demand={testId}>
      <summary className="flex cursor-pointer list-none items-center gap-2 text-[11px] font-medium text-[#625143] hover:text-[#213428] [&::-webkit-details-marker]:hidden">
        <span className="inline-block text-[9px] transition-transform group-open:rotate-90">▸</span>{title}
      </summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}

function LimitingFrequencies({ columns, measures }) {
  const rows = measures.filter((m) => m.cells.some((c) => c.hz));
  if (!rows.length) return <p className="text-[11px] text-[#8A7B6A]">No limiting frequencies were recorded.</p>;
  return (
    <div className="space-y-1 text-[11px]">
      {rows.map((m) => (
        <div key={m.id} className="flex flex-wrap items-baseline gap-x-4 text-[#625143]">
          <span className="min-w-[170px] text-[#8A7B6A]">{m.label}</span>
          {m.cells.map((c, i) => (
            <span key={c.columnKey}>{LAYOUT_TITLES[columns[i].quantity] || columns[i].quantity}: <span className="font-semibold text-[#1B1A1A]">{c.hz || "n/a"}</span></span>
          ))}
        </div>
      ))}
    </div>
  );
}

function EngineeringEvidence({ options }) {
  return (
    <div className="grid gap-6 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]" data-stage1-engineering-evidence="true">
      {options.map((o) => (
        <div key={o.evidenceKey || o.quantity} className="space-y-2">
          <div className="text-[12px] font-semibold text-[#1B1A1A]">{LAYOUT_TITLES[o.quantity] || `${o.quantity} Subwoofers`}</div>
          {o.ready && <p className="text-[11px] leading-snug text-[#4A230F]">{buildVerdictSummary(o.recommendation, { engineering: true })} {buildRankingText(o.recommendation)}</p>}
          {o.ready && <Stage1QualificationRows recommendation={o.recommendation} />}
        </div>
      ))}
    </div>
  );
}

export default function Stage1MethodologyOnDemand({ options, suitability }) {
  const { engineeringMode } = useEngineeringMode();
  const detail = preferenceDetailLines((options || []).map((o) => o?.recommendation?.simplerLayout).find(Boolean));
  return (
    <div className="space-y-2" data-stage1-methodology="true">
      {engineeringMode && (
        <Section title="Limiting frequencies and room notes (Engineering)" testId="frequencies">
          <div className="space-y-4">
            <LimitingFrequencies columns={suitability.columns} measures={suitability.measures} />
            <Stage1RoomNotes options={options} />
          </div>
        </Section>
      )}
      <Section title="Methodology and thresholds" testId="methodology">
        <div className="space-y-4">
          <Stage1MethodologySummary />
          {engineeringMode && <Stage1CriteriaNote />}
          {engineeringMode && detail.length > 0 && <div className="space-y-1 text-[11px] leading-snug text-[#4A230F]">{detail.map((l, i) => <p key={i}>{l}</p>)}</div>}
          {engineeringMode && <Stage1GraphLegend />}
        </div>
      </Section>
      {engineeringMode && <Section title="Engineering evidence" testId="engineering"><EngineeringEvidence options={options} /></Section>}
    </div>
  );
}
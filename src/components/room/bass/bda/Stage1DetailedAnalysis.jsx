// Stage1DetailedAnalysis.jsx
// ---------------------------------------------------------------------------
// One shared, collapsed-by-default section for the acoustician: qualification
// metrics with limiting frequencies, the 20–80 Hz screening context (null
// depths, primary smoothness, seat-to-seat variation), technical explanations,
// graph legends and the RP22 / Artcoustic qualification methodology. All of it
// is the evidence the cards previously showed; nothing is removed.

import React from "react";
import Stage1QualificationRows from "./Stage1QualificationRows";
import Stage1CriteriaNote from "./Stage1CriteriaNote";
import Stage1GraphLegend from "./Stage1GraphLegend";
import Stage1RoomNotes from "./Stage1RoomNotes";
import { screeningRows, MetricRow } from "./Stage1ScreeningRows";
import { preferenceDetailLines } from "./stage1PreferenceExplanation";
import { buildVerdictSummary, buildRankingText, UNABLE_TEXT } from "./stage1QualificationDisplay";

const LAYOUT_TITLES = { 1: "1 Subwoofer", 2: "2 Subwoofers", 4: "4 Subwoofers" };

const SectionLabel = ({ children }) => (
  <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#8A7B6A]">{children}</div>
);

function ArrangementDetail({ option }) {
  const summary = option.ready ? buildVerdictSummary(option.recommendation) : "";
  const ranking = option.ready ? buildRankingText(option.recommendation) : "";
  return (
    <div className="space-y-4" data-stage1-detail-quantity={option.quantity}>
      <div className="text-[13px] font-semibold text-[#1B1A1A]">
        {LAYOUT_TITLES[option.quantity] || `${option.quantity} Subwoofers`}
        {option.familyLabel && <span className="ml-2 text-[11px] font-normal text-[#8A7B6A]">{option.familyLabel}</span>}
      </div>
      {(summary || ranking) && (
        <div className="space-y-1 text-[11px] leading-snug text-[#4A230F]">
          {summary && <p>{summary}</p>}
          {ranking && <p className="text-[#213428]" data-stage1-ranking-text="true">{ranking}</p>}
        </div>
      )}
      <div>
        {option.ready
          ? <Stage1QualificationRows recommendation={option.recommendation} />
          : <MetricRow label="Acoustic evidence" value={UNABLE_TEXT} />}
      </div>
      {option.ready && (
        <div data-stage1-screening-context="true">
          <SectionLabel>Screening context · 20–80 Hz</SectionLabel>
          <div className="space-y-1">{screeningRows(option.screening)}</div>
        </div>
      )}
    </div>
  );
}

// The decision behind the dealer-facing recommendation, with its measures and the
// 2 dB threshold. The summary beneath the table states only the conclusion.
function PreferenceDetail({ options }) {
  const pref = options.map((o) => o.recommendation?.simplerLayout).find(Boolean);
  const lines = preferenceDetailLines(pref);
  if (!lines.length) return null;
  return (
    <div data-stage1-preference-detail="true">
      <SectionLabel>Number of subwoofer locations</SectionLabel>
      <div className="space-y-1 text-[11px] leading-snug text-[#4A230F]">
        {lines.map((line, i) => <p key={i}>{line}</p>)}
      </div>
    </div>
  );
}

export default function Stage1DetailedAnalysis({ options }) {
  const list = (options || []).filter(Boolean);
  if (!list.length) return null;
  return (
    <details className="group border-t border-[#E7E4DF] pt-3" data-stage1-detailed-analysis="true">
      <summary className="flex cursor-pointer list-none items-center gap-2 text-[12px] font-medium text-[#625143] hover:text-[#213428] [&::-webkit-details-marker]:hidden">
        <span className="inline-block text-[10px] transition-transform group-open:rotate-90">▸</span>
        Detailed acoustic analysis
      </summary>
      <div className="mt-5 space-y-6">
        <div className="grid gap-8 [grid-template-columns:repeat(auto-fit,minmax(240px,1fr))]">
          {list.map((option) => <ArrangementDetail key={option.evidenceKey || option.quantity} option={option} />)}
        </div>
        <PreferenceDetail options={list} />
        <Stage1RoomNotes options={list} />
        <Stage1GraphLegend />
        <Stage1CriteriaNote />
      </div>
    </details>
  );
}
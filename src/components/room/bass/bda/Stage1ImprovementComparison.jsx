// Stage1ImprovementComparison.jsx
// Detailed acoustic analysis, element 4: how ADI weighs an additional subwoofer
// location. A short statement of the provisional Artcoustic reference, then the
// recorded improvement of each comparison against it. It is design advice from the
// recorded evidence; it does not restate the main recommendation and is not an
// RP22 requirement. Presentation only.

import React from "react";
import Stage1MeterBar from "./Stage1MeterBar";
import { buildImprovementModel } from "./stage1DetailedAnalysisModel";

const OUTCOME_TEXT = {
  meaningful: { text: "Meaningful improvement", tone: "good", cls: "text-[#3F6B52]" },
  below: { text: "Below the reference", tone: "neutral", cls: "text-[#8A7B6A]" },
  rsp_only: { text: "RSP only, not counted", tone: "neutral", cls: "text-[#8A7B6A]" },
  traded: { text: "Gained at the cost of Primary seating", tone: "improve", cls: "text-[#9A6A1F]" },
};

const cap = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);

export default function Stage1ImprovementComparison({ options }) {
  const model = buildImprovementModel(options);
  if (!model) return null;
  return (
    <div data-stage1-preference-detail="true">
      <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#8A7B6A]">Number of subwoofer locations</div>
      <p className="mb-2 text-[11px] leading-snug text-[#625143]">
        ADI prefers an additional location only when it improves Primary or Secondary seating by at least {model.thresholdDb} dB. Gains that appear only at the RSP are not counted.
      </p>
      <div className="space-y-2">
        {model.items.map((item) => {
          const o = OUTCOME_TEXT[item.outcome];
          return (
            <div key={item.key} className="grid items-center gap-x-4 [grid-template-columns:minmax(150px,1.1fr)_minmax(140px,2fr)_minmax(120px,1fr)]" data-improvement-row={item.outcome}>
              <div className="text-[12px] text-[#1B1A1A]">{item.text}<div className="text-[10px] text-[#8A7B6A]">{cap(item.metric)}</div></div>
              <div>
                <div className="text-[13px] text-[#1B1A1A]">{item.improvementDb.toFixed(1)} dB</div>
                <Stage1MeterBar value={item.improvementDb} max={model.max} limit={model.thresholdDb} tone={o.tone} />
              </div>
              <div className={`text-[11px] ${o.cls}`}>{o.text}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
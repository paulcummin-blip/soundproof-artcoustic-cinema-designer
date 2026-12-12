// Stage1MethodologySummary.jsx
// Dealer-facing methodology: a short introduction, the existing assessment ranges
// and tolerances at a glance, and one sentence on the simpler-layout preference.
// Presentation only: every value is read from the existing constants.

import React from "react";
import {
  PROVISIONAL_P20_LIMIT_DB,
  QUALIFICATION_BAND_START_HZ,
  QUALIFICATION_BAND_END_HZ,
} from "@/components/room/bass/stage1/stage1AcousticQualification";
import { p19LimitWholeDb } from "./stage1QualificationDisplay";
import { MEANINGFUL_IMPROVEMENT_DB } from "./stage1SimplerLayoutPreference";

function Value({ label, value, note }) {
  return (
    <div className="rounded-md border border-[#EFEDE8] px-3 py-2">
      <div className="text-[10px] uppercase tracking-wide text-[#8A7B6A]">{label}</div>
      <div className="text-[15px] font-semibold text-[#1B1A1A]">{value}</div>
      <div className="text-[10px] text-[#8A7B6A]">{note}</div>
    </div>
  );
}

export default function Stage1MethodologySummary() {
  return (
    <div className="space-y-3" data-stage1-methodology-summary="true">
      <p className="text-[11px] leading-snug text-[#625143]">
        ADI assesses every arrangement from {QUALIFICATION_BAND_START_HZ} to {QUALIFICATION_BAND_END_HZ} Hz, independent of subwoofer model, after one shared correction. Only the RSP limit is an RP22 level; the seat limit is an Artcoustic provisional criterion, not an RP22 requirement.
      </p>
      <div className="grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(150px,1fr))]">
        <Value label="Band" value={`${QUALIFICATION_BAND_START_HZ}–${QUALIFICATION_BAND_END_HZ} Hz`} note="Assessed range" />
        <Value label="RSP vs target" value={`±${p19LimitWholeDb()} dB`} note="RP22 P19 Level 1" />
        <Value label="Seats vs RSP" value={`±${PROVISIONAL_P20_LIMIT_DB} dB`} note="Artcoustic provisional" />
      </div>
      <p className="text-[11px] leading-snug text-[#625143]">
        ADI prefers the simpler layout unless an additional location improves seat response by at least {MEANINGFUL_IMPROVEMENT_DB} dB.
      </p>
    </div>
  );
}
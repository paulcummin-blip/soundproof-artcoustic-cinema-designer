// NoPrimarySeatsPrompt.jsx
// Concise prompt shown above the Stage 1 layouts while seats exist but none is
// classified Primary. It assigns nothing and changes no method: "Choose Primary
// seats" only takes the designer to the existing Seat Priority controls.

import React from "react";
import { hasNoPrimarySeat } from "@/components/utils/seatPriorityAuthority";
import { requestReviewPrimarySeating } from "./primarySeatingGuidance";

const FONT = { fontFamily: "Didact Gothic, sans-serif" };

export default function NoPrimarySeatsPrompt({ seatingPositions }) {
  if (!hasNoPrimarySeat(seatingPositions)) return null;
  return (
    <section
      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#DCDBD6] bg-[#F8F7F4] px-5 py-3"
      data-no-primary-seats-prompt="true"
    >
      <div style={FONT}>
        <p className="text-[14px] font-semibold text-[#1B1A1A]">Which seats matter most?</p>
        <p className="mt-0.5 text-[13px] text-[#3E4349]">
          No Primary seats are selected. Select the most important listening positions so ADI can prioritise them.
        </p>
      </div>
      <button
        type="button"
        onClick={requestReviewPrimarySeating}
        className="min-h-11 rounded-md bg-[#213428] px-4 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#2A4434]"
        style={FONT}
      >
        Choose Primary seats
      </button>
    </section>
  );
}
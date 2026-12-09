// PrimarySeatingAdvisory.jsx
// Compact inline ADI seating-priority advisory, shown above the layout cards when
// more than two seats are Primary and no assessed arrangement meets the Primary
// seating criterion. It never changes a seat's priority: "Review seating" only
// takes the designer to the existing seating controls. Dismissed once per set of
// engineering inputs (either action), so an unchanged design is not raised again.

import React, { useMemo, useState } from "react";
import { AudioLines } from "lucide-react";
import { useActiveProjectId } from "@/components/state/project-session";
import {
  buildPrimarySeatingGuidance,
  hasGuidanceBeenShown,
  rememberGuidanceShown,
  requestReviewPrimarySeating,
} from "./primarySeatingGuidance";

const FONT = { fontFamily: "Didact Gothic, sans-serif" };

export default function PrimarySeatingAdvisory({ options, seatingPositions }) {
  const projectId = useActiveProjectId();
  const guidance = useMemo(
    () => buildPrimarySeatingGuidance(options, seatingPositions),
    [options, seatingPositions],
  );
  const [dismissedSignature, setDismissedSignature] = useState(null);
  const signature = guidance?.signature || null;

  if (!guidance) return null;
  if (dismissedSignature === signature || hasGuidanceBeenShown(projectId, signature)) return null;

  const dismiss = () => {
    rememberGuidanceShown(projectId, signature);
    setDismissedSignature(signature);
  };
  const review = () => {
    dismiss();
    requestReviewPrimarySeating();
  };

  return (
    <section
      className="rounded-lg border border-[#DCDBD6] bg-white px-5 py-4"
      data-primary-seating-advisory="true"
      aria-label="ADI design recommendation"
    >
      <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#213428]">
        <AudioLines className="h-3.5 w-3.5" aria-hidden="true" />
        <span style={FONT}>ADI · Design recommendation</span>
      </div>
      <h5 className="mt-2 text-[16px] font-semibold text-[#1B1A1A]" style={FONT}>
        Optimise your listening area
      </h5>
      <p className="mt-1 text-[13px] leading-relaxed text-[#3E4349]">{guidance.inlineSummary}</p>
      {guidance.suggestedSeats && (
        <p className="mt-2 text-[13px] font-semibold text-[#1B1A1A]">
          Suggested Primary seats: {guidance.suggestedSeats}.
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={review}
          className="min-h-11 rounded-md bg-[#213428] px-4 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#2A4434]"
        >
          Review seating
        </button>
        <button
          type="button"
          onClick={dismiss}
          className="min-h-11 rounded-md px-3 py-2 text-[13px] font-semibold text-[#625143] transition-colors hover:bg-[#F8F7F4] hover:text-[#213428]"
        >
          Keep current layout
        </button>
      </div>
    </section>
  );
}
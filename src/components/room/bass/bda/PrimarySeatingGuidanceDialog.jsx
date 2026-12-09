// PrimarySeatingGuidanceDialog.jsx
// ADI seating-priority guidance. Shown once per set of engineering inputs when
// more than two seats are Primary and no assessed arrangement meets the Primary
// seating consistency criterion. Never changes a seat's priority: "Review
// Primary seating" only takes the designer to the existing seating controls.

import React, { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useActiveProjectId } from "@/components/state/project-session";
import {
  buildPrimarySeatingGuidance,
  hasGuidanceBeenShown,
  rememberGuidanceShown,
  requestReviewPrimarySeating,
} from "./primarySeatingGuidance";

const BUTTON = "min-h-11 rounded-md px-4 py-2 text-[14px] font-semibold transition-colors";

export default function PrimarySeatingGuidanceDialog({ options, seatingPositions }) {
  const projectId = useActiveProjectId();
  const guidance = useMemo(
    () => buildPrimarySeatingGuidance(options, seatingPositions),
    [options, seatingPositions],
  );
  const [open, setOpen] = useState(false);
  const signature = guidance?.signature || null;

  // Raised once per set of engineering inputs: remembered when shown, so an
  // unchanged design is never interrupted again, whichever choice is made.
  useEffect(() => {
    if (!signature) { setOpen(false); return; }
    if (hasGuidanceBeenShown(projectId, signature)) return;
    rememberGuidanceShown(projectId, signature);
    setOpen(true);
  }, [projectId, signature]);

  if (!guidance) return null;

  const review = () => {
    setOpen(false);
    requestReviewPrimarySeating();
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-md border-[#DCDBD6] bg-white" data-primary-seating-guidance="true">
        <DialogHeader>
          <DialogTitle className="text-[18px] font-semibold text-[#213428]" style={{ fontFamily: "Didact Gothic, sans-serif" }}>
            Optimise your listening area
          </DialogTitle>
          <DialogDescription className="sr-only">ADI seating-priority guidance</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-[14px] leading-relaxed text-[#3E4349]">
          <p>{guidance.summary}</p>
          <p>The acoustic predictions indicate that achieving consistent bass performance across all {guidance.primaryCountWord} Primary seats is challenging.</p>
          {guidance.advice.map((line) => (
            <p key={line} className="text-[13px] text-[#625143]">{line}</p>
          ))}
          <p>Artcoustic recommends prioritising fewer Primary listening positions to allow ADI to optimise performance where it matters most.</p>
          <p className="text-[13px] text-[#625143]">All remaining seats will continue to be assessed as Secondary listening positions.</p>
        </div>
        <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={() => setOpen(false)}
            className={`${BUTTON} border border-[#DCDBD6] bg-white text-[#3E4349] hover:bg-[#F8F7F4]`}
          >
            Retain current design objective
          </button>
          <button
            type="button"
            onClick={review}
            className={`${BUTTON} bg-[#213428] text-white hover:bg-[#2A4434]`}
          >
            Review Primary seating
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
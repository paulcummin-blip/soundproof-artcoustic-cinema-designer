// SeatPriorityHelper.jsx
// ---------------------------------------------------------------------------
// "Which seats matter most?" — a compact, once-per-design helper shown when
// seating is first established in a new design (every seat starts Secondary).
//
// It never changes a seat's priority and has no seat-selection UI of its own:
// its main action takes the designer to the existing Seat Priority controls.
// Dealt with once (close or main action), it is remembered for the design and
// never shown again when seats are added or adjusted. "Don't show this helper
// again" is remembered for the user across projects and sessions.
// ---------------------------------------------------------------------------

import React, { useEffect, useState } from "react";
import { X } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { requestReviewPrimarySeating } from "@/components/room/bass/bda/primarySeatingGuidance";
import SeatPriorityIllustration from "./SeatPriorityIllustration";
import { hasPrimarySeat, shouldOfferSeatPriorityHelper } from "./seatPriorityHelperLogic";
import {
  hasSeenSeatPriorityHelper,
  markSeatPriorityHelperSeen,
  readCachedHelperOptOut,
  loadHelperOptOut,
  saveHelperOptOut,
} from "./seatPriorityHelperStore";

const FONT = { fontFamily: "Didact Gothic, sans-serif" };

export default function SeatPriorityHelper({ seats, projectId, readOnly = false }) {
  const [optedOut, setOptedOut] = useState(readCachedHelperOptOut);
  const [preferenceLoaded, setPreferenceLoaded] = useState(false);
  const [latched, setLatched] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [dontShowAgain, setDontShowAgain] = useState(false);

  useEffect(() => {
    let live = true;
    loadHelperOptOut().then((value) => {
      if (!live) return;
      setOptedOut(value);
      setPreferenceLoaded(true);
    });
    return () => { live = false; };
  }, []);

  const eligible = shouldOfferSeatPriorityHelper({
    seats, projectId, readOnly, optedOut, preferenceLoaded,
    seen: hasSeenSeatPriorityHelper(projectId),
  });

  // A design the designer has already begun to classify never needs the helper:
  // remember that, so it cannot return later.
  useEffect(() => {
    if (projectId && hasPrimarySeat(seats)) markSeatPriorityHelperSeen(projectId);
  }, [projectId, seats]);

  // Once offered it stays until dealt with, even as the preference or seats settle.
  useEffect(() => {
    if (eligible && !latched) setLatched(true);
  }, [eligible, latched]);

  if (!latched || dismissed) return null;

  const finish = (goToControls) => {
    markSeatPriorityHelperSeen(projectId);
    if (dontShowAgain) saveHelperOptOut(true);
    setDismissed(true);
    if (goToControls) requestReviewPrimarySeating();
  };

  return (
    <section
      className="relative rounded-xl border border-[#DCDBD6] bg-white px-5 py-4 shadow-sm"
      data-seat-priority-helper="true"
      aria-label="Which seats matter most?"
    >
      <button
        type="button"
        onClick={() => finish(false)}
        aria-label="Close"
        className="absolute right-3 top-3 rounded p-1 text-[#8A7B6A] transition-colors hover:bg-[#F8F7F4] hover:text-[#213428]"
      >
        <X className="h-4 w-4" />
      </button>

      <h5 className="pr-8 text-[18px] font-bold text-[#1B1A1A]" style={FONT}>Which seats matter most?</h5>
      <p className="mt-1.5 text-[13px] leading-relaxed text-[#3E4349]" style={FONT}>
        Select the most important listening positions as Primary seats. ADI will prioritise acoustic
        performance at these positions while optimising the remaining seats.
      </p>

      <div className="my-3">
        <SeatPriorityIllustration />
      </div>

      <label className="flex cursor-pointer items-center gap-2 text-[13px] text-[#3E4349]" style={FONT}>
        <Checkbox
          checked={dontShowAgain}
          onCheckedChange={(v) => setDontShowAgain(v === true)}
          aria-label="Don't show this helper again"
        />
        Don't show this helper again
      </label>

      <button
        type="button"
        onClick={() => finish(true)}
        className="mt-3 min-h-11 w-full rounded-md bg-[#213428] px-4 py-2 text-[14px] font-semibold text-white transition-colors hover:bg-[#2A4434]"
        style={FONT}
      >
        Choose Primary seats
      </button>
    </section>
  );
}
// Stage1RoomNotes.jsx
// Room-specific notes for the Detailed acoustic analysis: where the remaining
// limit sits in this room (seat group, deviation, frequency) and, when no
// arrangement qualifies, the WaveForming dependency on placement. Presentation
// only: the lines come from the evidence the qualification already recorded and
// are the ones the summary used to repeat beside the table.

import React from "react";
import { buildSecondaryRoomGuidance, buildStage1RoomGuidance } from "./stage1RoomGuidance";
import { showChallengingRoomAdvisory } from "./stage1RecommendationVerdict";
import { presentationStateOf } from "./stage1PresentationState";

export default function Stage1RoomNotes({ options }) {
  // One set of notes: the Secondary-seating limit when RSP and Primary are met,
  // otherwise the limit of the best available arrangement.
  const secondary = buildSecondaryRoomGuidance(options);
  const lines = secondary.length ? secondary : buildStage1RoomGuidance(options);
  const primaryMet = (options || []).some((o) => presentationStateOf(o) === "primary");
  const waveForming = showChallengingRoomAdvisory(options) && !primaryMet;
  if (!lines.length && !waveForming) return null;
  return (
    <div data-stage1-room-notes="true">
      <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#8A7B6A]">Room-specific notes</div>
      <div className="space-y-1 text-[11px] leading-relaxed text-[#625143]">
        {lines.length > 0 && <p data-stage1-room-guidance="true">{lines.join(" ")}</p>}
        {waveForming && <p className="text-[#8B8378]">WaveForming relies on appropriate subwoofer quantities and placement.</p>}
      </div>
    </div>
  );
}
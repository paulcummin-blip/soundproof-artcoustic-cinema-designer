// RoomLimitationGuidance.jsx
// Concise, room-specific guidance from existing run evidence. Read-only.

import React from "react";
import { buildOptimiserRoomGuidance } from "./optimiserRoomGuidance.js";

export default function RoomLimitationGuidance({ evidence = null, className = "" }) {
  const lines = buildOptimiserRoomGuidance(evidence);
  if (!lines.length) return null;
  return (
    <div className={`rounded-md border border-[#E7E5E0] bg-white p-2.5 ${className}`} data-room-limitation-guidance="true">
      <div className="text-[10px] font-semibold tracking-wide text-[#3E4349]">WHAT LIMITS THIS ROOM</div>
      <div className="mt-1 space-y-1 text-[11px] leading-relaxed text-[#3E4349]">
        {lines.map((text) => <p key={text}>{text}</p>)}
      </div>
    </div>
  );
}
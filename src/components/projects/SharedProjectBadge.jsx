// SharedProjectBadge.jsx
// -----------------------
// Authoritative editing-status line shown beneath the Open button on a shared
// project card (UI-02). The "shared" identity itself lives in the dealer banner.

import React from "react";

export default function SharedProjectBadge({ statusLabel = null }) {
  if (!statusLabel) return null;
  return (
    <div style={{ fontSize: 11, color: "#8B8378", fontStyle: "italic" }}>
      {statusLabel}
    </div>
  );
}
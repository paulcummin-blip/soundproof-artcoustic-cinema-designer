// SharedProjectBadge.jsx
// -----------------------
// SHARE-01 pilot: the shared-project indicator shown on the recipient's
// project card, identifying the originating dealer and the editing status.
// SHARE-02M: the status line is authoritative (passed in), not a static label.

import React from "react";

const BRAND = {
  shared: "#3F5A4A",
  border: "#D9D5CE",
  bg: "#FFFFFF",
  text: "#1B1A1A",
  subtext: "#625143",
  muted: "#8B8378",
};

export default function SharedProjectBadge({ originatingAccount, statusLabel = null }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          padding: "4px 10px",
          borderRadius: 999,
          border: `1px solid ${BRAND.shared}`,
          background: "rgba(63,90,74,0.08)",
          fontSize: 11,
          fontWeight: 600,
          color: BRAND.shared,
          letterSpacing: "0.02em",
          alignSelf: "flex-start",
        }}
      >
        <span
          style={{
            width: 7,
            height: 7,
            borderRadius: 7,
            background: BRAND.shared,
          }}
          aria-hidden
        />
        Shared with Me
      </div>
      {originatingAccount && (
        <div style={{ fontSize: 12, color: BRAND.subtext, lineHeight: 1.4 }}>
          Originating dealer:{" "}
          <span style={{ fontWeight: 600, color: BRAND.text }}>
            {originatingAccount}
          </span>
        </div>
      )}
      {statusLabel && (
        <div style={{ fontSize: 11, color: BRAND.muted, fontStyle: "italic" }}>
          {statusLabel}
        </div>
      )}
    </div>
  );
}
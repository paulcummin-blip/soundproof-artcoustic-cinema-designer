import React from "react";

// SHARE-06: prominent card header for the verified pilot recipient.
// Shared cards show the originating dealer account; the recipient's own
// projects show a muted "My project" header so the two are distinct.
// Display only — changes no ownership, sharing or save behaviour.
export default function DealerOriginBanner({ dealerName = null, shared = false }) {
  const label = shared ? (dealerName || "Dealer account unknown") : "My project";
  return (
    <div
      style={{
        padding: "10px 22px",
        background: shared ? "#E8EDE8" : "#F3EFE9",
        borderBottom: "1px solid #E2DED7",
        lineHeight: 1.35,
      }}
    >
      <div
        style={{
          fontSize: 12,
          fontWeight: 700,
          letterSpacing: "0.08em",
          textTransform: "uppercase",
          color: "#213428",
          fontFamily: "Didact Gothic, sans-serif",
        }}
      >
        {label}
      </div>
      <div style={{ fontSize: 11, color: "#625143", marginTop: 2 }}>
        {shared ? "Originating dealer" : "Owned by you"}
      </div>
    </div>
  );
}
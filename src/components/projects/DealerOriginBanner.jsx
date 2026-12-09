import React from "react";
import { Share2 } from "lucide-react";
import {
  OWNERSHIP_HEADER,
  ownershipTitleStyle,
  ownershipSubtitleStyle,
} from "@/components/projects/ownershipHeaderStyle";

// SHARE-06: prominent card header for the verified pilot recipient.
// Shared cards show the originating dealer account; the recipient's own
// projects show a muted "My project" header so the two are distinct.
// UI-02: shared cards also show a small green sharing icon on the right.
// Display only — changes no ownership, sharing or save behaviour.
export default function DealerOriginBanner({ dealerName = null, shared = false, sharedOut = false }) {
  // UI-03: dealer's own card while actively shared with Artcoustic.
  if (sharedOut) {
    return (
      <div style={{ padding: OWNERSHIP_HEADER.padding, background: OWNERSHIP_HEADER.dealerBg, borderBottom: `1px solid ${OWNERSHIP_HEADER.border}`, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <div style={ownershipTitleStyle}>
          Shared with Artcoustic
        </div>
        <span title="Shared with Artcoustic" aria-label="Shared with Artcoustic" style={{ display: "inline-flex", flexShrink: 0 }}>
          <Share2 size={16} color="#2F6B45" />
        </span>
      </div>
    );
  }
  const label = shared ? (dealerName || "Dealer account unknown") : "My project";
  return (
    <div
      style={{
        padding: OWNERSHIP_HEADER.padding,
        background: shared ? OWNERSHIP_HEADER.dealerBg : OWNERSHIP_HEADER.internalBg,
        borderBottom: `1px solid ${OWNERSHIP_HEADER.border}`,
        lineHeight: 1.35,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 8,
      }}
    >
      <div style={{ minWidth: 0 }}>
        <div style={ownershipTitleStyle}>
          {label}
        </div>
        <div style={ownershipSubtitleStyle}>
          {shared ? "Originating dealer" : "Owned by you"}
        </div>
      </div>
      {shared && (
        <span title="Shared with you" aria-label="Shared with you" style={{ display: "inline-flex", flexShrink: 0 }}>
          <Share2 size={16} color="#2F6B45" />
        </span>
      )}
    </div>
  );
}
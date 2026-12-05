import React from "react";

// Shown when the shared-project list could not be retrieved or verified. It is
// never shown for a successful empty list or for a confirmed denial. Projects
// still on screen were verified earlier and are said to be so.
export default function SharedListUnavailableNotice({ stale, onRetry, retrying, style }) {
  return (
    <div
      role="alert"
      style={{
        padding: "12px 16px",
        borderRadius: 10,
        border: "1px solid #D9C9A8",
        background: "#FBF6EA",
        color: "#625143",
        fontSize: 14,
        display: "flex",
        alignItems: "center",
        gap: 12,
        flexWrap: "wrap",
        ...style,
      }}
    >
      <span>
        Shared projects are temporarily unavailable.
        {stale ? " Projects shown were last verified earlier and have not been re-checked." : ""}
      </span>
      <button
        type="button"
        onClick={onRetry}
        disabled={retrying}
        style={{
          padding: "6px 12px",
          borderRadius: 8,
          border: "1px solid #213428",
          background: "#FFFFFF",
          color: "#213428",
          cursor: retrying ? "default" : "pointer",
          fontSize: 13,
          fontWeight: 600,
        }}
      >
        {retrying ? "Retrying…" : "Retry"}
      </button>
    </div>
  );
}
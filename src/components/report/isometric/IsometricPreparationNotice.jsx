// IsometricPreparationNotice.jsx
// ---------------------------------------------------------------------------
// The one dealer-facing notice (and the one Retry image control) for a 3D
// illustration that could not be prepared. Screen only.

import React from "react";
import { Button } from "@/components/ui/button";
import { RETRY_IMAGE_LABEL } from "./isometricPreparation";

export default function IsometricPreparationNotice({ message, onRetry, className = "client-report-screen-only" }) {
  if (!message) return null;
  return (
    <div
      role="status"
      data-isometric-preparation-notice
      className={className}
      style={{
        padding: "8px 32px",
        fontSize: 12,
        color: "#4A230F",
        fontFamily: "Didact Gothic, Century Gothic, sans-serif",
        display: "flex",
        alignItems: "center",
        gap: 12,
        flexWrap: "wrap",
      }}
    >
      <span>{message}</span>
      <Button
        type="button"
        size="sm"
        onClick={onRetry}
        style={{
          fontFamily: "Didact Gothic, Century Gothic, sans-serif",
          backgroundColor: "#213428",
          border: "1px solid #213428",
          color: "#FFFFFF",
          whiteSpace: "nowrap",
          flexShrink: 0,
        }}
      >
        {RETRY_IMAGE_LABEL}
      </Button>
    </div>
  );
}
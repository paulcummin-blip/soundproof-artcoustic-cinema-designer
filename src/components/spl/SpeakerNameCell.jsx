import React from "react";
import { ChevronDown } from "lucide-react";

// Presentation-only speaker identity for a comparison row: the manufacturer in
// small understated text above a prominent model name. When a native <select>
// is passed as children it is laid invisibly over the cell, so choosing a
// speaker works exactly as before.
export default function SpeakerNameCell({ eyebrow = null, manufacturer = "", model = "", placeholder = "Choose alternative speaker", color = "#1B1A1A", mutedColor = "#625143", children = null }) {
  return (
    <div style={{ position: "relative", minWidth: 0 }}>
      {eyebrow && (
        <div style={{ fontSize: 11, letterSpacing: "0.08em", textTransform: "uppercase", color: mutedColor, marginBottom: 2 }}>{eyebrow}</div>
      )}
      {manufacturer && (
        <div style={{ fontSize: 12, fontWeight: 500, color: mutedColor, lineHeight: 1.2, marginBottom: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{manufacturer}</div>
      )}
      <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
        <div style={{ fontSize: model ? 23 : 15, fontWeight: 700, lineHeight: 1.2, color: model ? color : mutedColor, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", minWidth: 0 }}>
          {model || placeholder}
        </div>
        {children && <ChevronDown size={16} color={mutedColor} style={{ flexShrink: 0 }} />}
      </div>
      {children && React.cloneElement(children, {
        style: { position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0, cursor: "pointer", border: 0 },
      })}
    </div>
  );
}
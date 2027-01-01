import React, { useState } from "react";
import { SlidersHorizontal, ChevronDown } from "lucide-react";

const FONT = "'Didact Gothic', 'Century Gothic', sans-serif";

// One discreet control that holds every optional graph layer and control.
// Closed by default so the default graph stays clean. Presentation only.
export default function GraphOptionsPanel({ children, defaultOpen = false, label = "Graph Options" }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div style={{ fontFamily: FONT }}>
      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          style={{
            display: "inline-flex", alignItems: "center", gap: 6, height: 26, padding: "0 10px",
            borderRadius: 9999, border: "1px solid #DCDBD6", background: open ? "#F1F0EE" : "#FFFFFF",
            color: "#625143", fontSize: 11, fontWeight: 600, fontFamily: FONT, cursor: "pointer",
          }}
        >
          <SlidersHorizontal size={12} />
          {label}
          <ChevronDown size={12} style={{ transform: open ? "rotate(180deg)" : "none", transition: "transform 0.15s ease" }} />
        </button>
      </div>
      {open && (
        <div style={{ marginTop: 8, border: "1px solid #ECEAE5", borderRadius: 10, background: "#FBFAF8", padding: 12 }}>
          {children}
        </div>
      )}
    </div>
  );
}
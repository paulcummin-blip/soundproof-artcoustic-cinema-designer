// ProjectEditingStatusNotice.jsx
// -------------------------------
// SHARE-02C: restrained amber status shown on a pilot project card while the
// other participant holds editing control. UI-03: optional lock icon and
// multi-line detail.

import React from "react";
import { Lock } from "lucide-react";

const AMBER = "#7A5B22";

export default function ProjectEditingStatusNotice({ title, detail, locked = false }) {
  return (
    <div
      role="status"
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 2,
        padding: "8px 10px",
        borderRadius: 6,
        border: "1px solid rgba(122,91,34,0.25)",
        background: "rgba(122,91,34,0.06)",
        fontFamily: "'Didact Gothic', 'Century Gothic', sans-serif",
      }}
    >
      <div style={{ fontSize: 13, fontWeight: 700, color: AMBER, lineHeight: 1.3, display: "flex", alignItems: "center", gap: 6 }}>
        {locked && <Lock size={14} aria-hidden />}
        {title}
      </div>
      {detail && <div style={{ fontSize: 12, color: "#625143", lineHeight: 1.4 }}>{detail}</div>}
    </div>
  );
}
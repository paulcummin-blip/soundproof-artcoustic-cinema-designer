// CollapsibleRegion.jsx
// A subtle height transition for content that stays mounted. Collapsing only
// hides the content: nothing is unmounted, so nothing recalculates. Overflow is
// clipped only while closed or moving, so hover previews are not cut off when open.

import React, { useEffect, useState } from "react";

export default function CollapsibleRegion({ open, instant = false, children, ...rest }) {
  const [settled, setSettled] = useState(open);
  useEffect(() => {
    if (instant) { setSettled(open); return undefined; }
    setSettled(false);
    if (!open) return undefined;
    const timer = setTimeout(() => setSettled(true), 340);
    return () => clearTimeout(timer);
  }, [open, instant]);

  return (
    <div
      {...rest}
      aria-hidden={!open}
      inert={open ? undefined : ""}
      style={{
        display: "grid",
        gridTemplateRows: open ? "1fr" : "0fr",
        opacity: open ? 1 : 0,
        transition: instant ? "none" : "grid-template-rows 300ms ease, opacity 220ms ease",
        overflowAnchor: "none",
      }}
    >
      <div style={{ minHeight: 0, overflow: open && settled ? "visible" : "hidden" }}>{children}</div>
    </div>
  );
}
// Stage1HoverEnlarge.jsx
// Presentation only: wraps an existing Stage 1 illustration or graph and shows
// the same component again, about twice the size, in a floating preview.
// Hover for ~350 ms opens it and leaving dismisses it; a click or tap pins it
// open until Escape, an outside click or the close button. The preview is a
// fixed-position overlay in a portal, so cards and page layout never move, and
// it re-renders existing props only: no calculation, no request.

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

export const HOVER_DELAY_MS = 350;
const TARGET_SCALE = 2;
const VIEWPORT_MARGIN = 12;
const PAD = 12;

function EnlargedPreview({ anchor, pinned, label, onClose, children }) {
  const innerRef = useRef(null);
  const [layout, setLayout] = useState(null);

  useLayoutEffect(() => {
    const naturalH = innerRef.current?.offsetHeight || anchor.height;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const fit = Math.min(
      (vw - 2 * (VIEWPORT_MARGIN + PAD)) / anchor.width,
      (vh - 2 * (VIEWPORT_MARGIN + PAD)) / naturalH,
    );
    const scale = Math.max(1, Math.min(TARGET_SCALE, fit));
    const boxW = anchor.width * scale + 2 * PAD;
    const boxH = naturalH * scale + 2 * PAD;
    const clamp = (value, size, limit) => Math.max(VIEWPORT_MARGIN, Math.min(value, limit - VIEWPORT_MARGIN - size));
    setLayout({
      scale, boxW, boxH,
      left: clamp(anchor.left + anchor.width / 2 - boxW / 2, boxW, vw),
      top: clamp(anchor.top + anchor.height / 2 - boxH / 2, boxH, vh),
    });
  }, [anchor]);

  return createPortal(
    <div
      role="dialog" aria-label={`Enlarged ${label}`} data-stage1-enlarged-preview={pinned ? "pinned" : "hover"}
      onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}
      className="fixed z-[1000] rounded-lg border border-[#D9D5CE] bg-white shadow-[0_8px_28px_rgba(33,52,40,0.16)]"
      style={{
        left: layout?.left ?? 0, top: layout?.top ?? 0,
        width: layout?.boxW, height: layout?.boxH,
        visibility: layout ? "visible" : "hidden",
        pointerEvents: pinned ? "auto" : "none",
      }}
    >
      <div ref={innerRef} style={{
        position: "absolute", left: PAD, top: PAD, width: anchor.width,
        transform: layout ? `scale(${layout.scale})` : undefined, transformOrigin: "top left",
      }}>
        {children}
      </div>
      {pinned && (
        <button type="button" onClick={onClose} aria-label="Close enlarged preview"
          className="absolute right-1.5 top-1.5 inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#D9D5CE] bg-white/90 text-[#625143] hover:bg-[#F3F1EC]"
          style={{ touchAction: "manipulation" }}>
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>,
    document.body,
  );
}

export default function Stage1HoverEnlarge({ label, renderEnlarged, disabled = false, children }) {
  const triggerRef = useRef(null);
  const timer = useRef(null);
  const [anchor, setAnchor] = useState(null);
  const [pinned, setPinned] = useState(false);

  const clearTimer = () => { clearTimeout(timer.current); timer.current = null; };
  const measure = () => {
    const r = triggerRef.current?.getBoundingClientRect();
    return r && r.width > 0 ? { left: r.left, top: r.top, width: r.width, height: r.height } : null;
  };
  const close = useCallback(() => { clearTimeout(timer.current); timer.current = null; setPinned(false); setAnchor(null); }, []);
  useEffect(() => close, [close]);

  useEffect(() => {
    if (!pinned) return undefined;
    const onKey = (e) => { if (e.key === "Escape") close(); };
    const onDown = (e) => {
      if (triggerRef.current?.contains(e.target) || e.target.closest?.("[data-stage1-enlarged-preview]")) return;
      close();
    };
    // A pinned preview is positioned for the current viewport, so a rotation or
    // resize (e.g. iPad orientation change) simply dismisses it.
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("resize", close);
    };
  }, [pinned, close]);

  if (disabled) return <>{children}</>;

  const onPointerEnter = (e) => {
    if (e.pointerType === "touch" || pinned) return;
    clearTimer();
    timer.current = setTimeout(() => setAnchor(measure()), HOVER_DELAY_MS);
  };
  const onPointerLeave = () => { clearTimer(); if (!pinned) setAnchor(null); };
  const onClick = (e) => {
    if (e.target.closest?.("button, a")) return; // keep the graph's own Retry control working
    // Opening or closing a preview is never a selection of the layout card.
    e.stopPropagation();
    if (pinned) { close(); return; }
    clearTimer();
    const next = anchor || measure();
    if (next) { setAnchor(next); setPinned(true); }
  };
  const onKeyDown = (e) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onClick(e); }
  };

  return (
    <div ref={triggerRef} role="button" tabIndex={0} aria-label={`Enlarge ${label}`}
      className="cursor-zoom-in" data-stage1-enlargeable={label}
      style={{ touchAction: "manipulation", WebkitTapHighlightColor: "transparent" }}
      onPointerEnter={onPointerEnter} onPointerLeave={onPointerLeave} onClick={onClick} onKeyDown={onKeyDown}>
      {children}
      {anchor && (
        <EnlargedPreview anchor={anchor} pinned={pinned} label={label} onClose={close}>
          {renderEnlarged()}
        </EnlargedPreview>
      )}
    </div>
  );
}
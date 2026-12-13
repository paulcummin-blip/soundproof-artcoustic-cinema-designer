// ProgressiveSection.jsx
// One numbered row of the Subwoofer Design workflow: the number (or a completed
// tick), the section title, a one-line summary of what the section holds, and
// an optional detail block (the Bass Performance level tiles).
//
// A locked section is stated as waiting for its input and cannot be opened. A
// completed section can always be reopened. Presentation only: the body stays
// mounted while folded, so nothing recalculates when a section is closed.

import React from "react";
import { Check, ChevronDown } from "lucide-react";
import CollapsibleRegion from "./CollapsibleRegion";
import { SECTION_STATE } from "./progressiveWorkflow";

export default function ProgressiveSection({
  number,
  title,
  state = SECTION_STATE.ACTIVE,
  summary = null,
  lockedHint = null,
  lockedAction = null,
  open = true,
  onToggle,
  detail = null,
  sectionKey,
  children,
}) {
  const locked = state === SECTION_STATE.LOCKED;
  const complete = state === SECTION_STATE.COMPLETE;
  const expanded = !locked && open === true;

  const toggle = () => {
    if (locked || typeof onToggle !== "function") return;
    onToggle();
  };

  return (
    <section
      className="rounded-lg border border-[#E2DED7] bg-white"
      data-bda-section={sectionKey}
      data-section-state={state}
    >
      <div
        role="button"
        tabIndex={locked ? -1 : 0}
        aria-expanded={expanded}
        aria-disabled={locked || undefined}
        onClick={toggle}
        onKeyDown={(event) => {
          if (locked) return;
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            toggle();
          }
        }}
        className={`flex items-start gap-3 px-3 py-2.5 transition-colors ${
          locked ? "cursor-default" : "cursor-pointer hover:bg-[#FBFAF7]"
        }`}
      >
        <span
          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
            complete
              ? "bg-[#213428] text-white"
              : locked
                ? "border border-[#D9D5CE] bg-[#F4F1EC] text-[#8A7B6A]"
                : "bg-[#213428] text-white"
          }`}
          aria-hidden="true"
        >
          {complete ? <Check className="h-3 w-3" strokeWidth={3} /> : number}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-[14px] font-semibold ${locked ? "text-[#8A7B6A]" : "text-[#1B1A1A]"}`}
              style={{ fontFamily: "Didact Gothic, sans-serif" }}
            >
              {title}
            </span>
            {!locked && (
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-[#625143] transition-transform duration-200 ${
                  expanded ? "rotate-180" : ""
                }`}
              />
            )}
          </div>

          {locked
            ? (lockedHint ? <p className="mt-0.5 text-[11px] leading-snug text-[#8A7B6A]">{lockedHint}</p> : null)
            : (summary ? <p className="mt-0.5 text-[11px] leading-snug text-[#625143]">{summary}</p> : null)}

          {/* The one way out of a locked section: a deliberate, stated action.
              It never opens the section on its own. */}
          {locked && lockedAction && (
            <div
              role="button"
              tabIndex={0}
              onClick={(event) => {
                event.stopPropagation();
                lockedAction.onClick?.();
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  event.stopPropagation();
                  lockedAction.onClick?.();
                }
              }}
              className="mt-1 inline-flex cursor-pointer select-none items-center text-[11px] font-semibold text-[#213428] underline underline-offset-2 hover:no-underline"
            >
              {lockedAction.label}
            </div>
          )}

          {!locked && detail}
        </div>
      </div>

      <CollapsibleRegion open={expanded}>
        <div className="border-t border-[#EFEDE8] px-3 py-3">{children}</div>
      </CollapsibleRegion>
    </section>
  );
}
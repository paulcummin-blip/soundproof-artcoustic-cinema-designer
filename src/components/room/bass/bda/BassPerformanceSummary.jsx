// BassPerformanceSummary.jsx
// The compact Bass Performance result shown when the section is folded: the
// four RP22 levels ADI achieves (P14, P18, P19, P20), one line stating what ADI
// has optimised and whether those settings are applied to the design, and a
// control to open the acoustic response and calibration settings.
//
// PRESENTATION ONLY. Every value comes from the same canonical authority
// (formatOfficialBassResults) as the performance strip, the reports and the
// sidebar summary. Nothing here recalculates, regrades or publishes.

import React from "react";
import { ChevronDown } from "lucide-react";
import RP22GradingPill from "@/components/ui/RP22GradingPill";
import { formatOfficialBassResults } from "@/components/room/bass/bassResultsPresentation";
import useSharedBassAuthorityState from "@/components/room/bass/useSharedBassAuthorityState";
import { resolveP14TargetSelectionState } from "@/components/room/bass/p14TargetSelectionState";
import { useEffectiveBassLifecycleState } from "@/components/room/bass/bda/useEffectiveBassLifecycle";

const PARAMS = [["p14", "P14"], ["p18", "P18"], ["p19", "P19"], ["p20", "P20"]];

function splitPillContent(resultText) {
  const text = String(resultText || "");
  const separator = text.indexOf(" · ");
  if (separator === -1) return { pillLabel: text, supportingText: null };
  return { pillLabel: text.slice(0, separator), supportingText: text.slice(separator + 3) };
}

export default function BassPerformanceSummary({ optimisation, onOpen }) {
  const { shared } = useSharedBassAuthorityState();
  const p14Selection = resolveP14TargetSelectionState(shared.authoritative?.requested);
  const effectiveLifecycle = useEffectiveBassLifecycleState(
    shared.scopeId, shared.versionId, shared.bassLifecycleState,
  );
  const formatted = formatOfficialBassResults(
    shared.completedBassAuthority,
    shared.lifecycle,
    shared.seatingPositions,
    Date.now(),
    p14Selection.noP14TargetSelected,
    {
      p14TargetBasis: shared.authoritative?.requested?.p14TargetBasis,
      p18TargetBasis: shared.authoritative?.requested?.p18TargetBasis,
    },
    shared.p19SeatAuthority,
    effectiveLifecycle,
  );

  const statement = optimisation || { headline: null, detail: null };

  return (
    <div className="mt-2" data-bass-performance-summary="true">
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
        {PARAMS.map(([key, label]) => {
          const pill = formatted.pills?.[key];
          if (!pill) return null;
          const { pillLabel, supportingText } = splitPillContent(pill.resultText);
          return (
            <div
              key={key}
              className="rounded-md border border-[#E2DED7] bg-[#FAF8F4] px-2 py-1.5"
              data-performance-tile={key}
            >
              <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-[#625143]">{label}</div>
              <div className="mt-1 flex items-center gap-1.5">
                <RP22GradingPill level={pill.level}>{pillLabel}</RP22GradingPill>
                {supportingText && (
                  <span className="text-[12px] font-semibold text-[#1B1A1A]">{supportingText}</span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="min-w-0">
          {statement.headline && (
            <div className="text-[11px] font-semibold text-[#213428]" data-optimisation-headline="true">
              {statement.headline}
            </div>
          )}
          {statement.detail && (
            <div className="text-[11px] leading-snug text-[#625143]" data-optimisation-detail="true">
              {statement.detail}
            </div>
          )}
        </div>
        <div
          role="button"
          tabIndex={0}
          onClick={(event) => {
            // The control sits inside the section's own header toggle: opening
            // the section must not also toggle it back closed.
            event.stopPropagation();
            onOpen?.();
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              event.stopPropagation();
              onOpen?.();
            }
          }}
          className="inline-flex cursor-pointer select-none items-center gap-1.5 text-[11px] font-semibold text-[#213428] underline underline-offset-2 hover:no-underline"
          data-performance-open="true"
        >
          View acoustic response and calibration settings
          <ChevronDown className="h-3.5 w-3.5" />
        </div>
      </div>
    </div>
  );
}
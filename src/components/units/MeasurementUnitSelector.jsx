import React from "react";
import { MEASUREMENT_UNITS } from "@/components/utils/measurementUnits";
import {
  isImperialMeasurementAvailable,
  useMeasurementPreferenceVersion,
} from "@/components/state/measurementPreferenceStore";

// Compact mm / cm / m segmented control. Metric only. Works with mouse, trackpad,
// touch (pointer events, no hover dependence, comfortable hit area) and keyboard
// (native radio semantics with arrow-key navigation).
export default function MeasurementUnitSelector({ value, onChange, disabled = false, label = "Units", className = "" }) {
  const refs = React.useRef([]);
  useMeasurementPreferenceVersion();

  // A metric sub-unit choice is meaningless while the designer works in feet
  // and inches. One engineering unit system means one choice, not two.
  if (isImperialMeasurementAvailable()) return null;

  const onKeyDown = (e, index) => {
    if (disabled) return;
    let next = null;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (index + 1) % MEASUREMENT_UNITS.length;
    if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (index + MEASUREMENT_UNITS.length - 1) % MEASUREMENT_UNITS.length;
    if (next === null) return;
    e.preventDefault();
    onChange(MEASUREMENT_UNITS[next]);
    refs.current[next]?.focus();
  };

  return (
    <div className={`inline-flex items-center gap-2 ${className}`}>
      <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#625143]">{label}</span>
      <div
        role="radiogroup"
        aria-label={label}
        className="inline-flex rounded-lg border border-[#DCDBD6] bg-white p-0.5"
      >
        {MEASUREMENT_UNITS.map((u, i) => {
          const active = u === value;
          return (
            <button
              key={u}
              ref={(el) => { refs.current[i] = el; }}
              type="button"
              role="radio"
              aria-checked={active}
              tabIndex={active ? 0 : -1}
              disabled={disabled}
              onClick={() => { if (!active) onChange(u); }}
              onKeyDown={(e) => onKeyDown(e, i)}
              className={`min-w-[40px] h-8 px-3 rounded-md text-xs font-semibold touch-manipulation select-none transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                active
                  ? "bg-[#213428] text-white"
                  : "bg-transparent text-[#3E4349] hover:bg-[#F6F3EE]"
              }`}
              style={{ fontFamily: "Didact Gothic, sans-serif" }}
            >
              {u}
            </button>
          );
        })}
      </div>
    </div>
  );
}
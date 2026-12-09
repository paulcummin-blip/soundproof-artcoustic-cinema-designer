import React, { useState } from "react";
import { Input } from "@/components/ui/input";
import useMeasurementUnit from "@/components/hooks/useMeasurementUnit";
import { formatLengthValue, lengthDraftPattern } from "@/components/utils/measurementUnits";

/**
 * A length input for a height that:
 * - Takes and returns METRES (canonical); shows and accepts the project's unit
 * - Displays the value at true 1 mm resolution when not focused
 * - Allows normal free-form editing while focused
 * - Never changes the stored/internal value precision
 */
export default function HeightInput({ value, onChange, className = "", style, disabled = false }) {
  const { unit, parse } = useMeasurementUnit();
  const [draft, setDraft] = useState(null); // null = not focused

  const shown = Number.isFinite(Number(value)) && value !== "" && value != null
    ? formatLengthValue(value, unit)
    : "";
  const displayValue = draft !== null ? draft : shown;

  return (
    <Input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      disabled={disabled}
      value={displayValue}
      className={className}
      style={style}
      onFocus={() => setDraft(shown)}
      onChange={(e) => {
        const text = e.target.value;
        if (!lengthDraftPattern(unit).test(text)) return;
        setDraft(text);
        const metres = parse(text, { allowNonPositive: true });
        if (metres !== null) onChange(metres);
      }}
      onBlur={() => setDraft(null)}
    />
  );
}
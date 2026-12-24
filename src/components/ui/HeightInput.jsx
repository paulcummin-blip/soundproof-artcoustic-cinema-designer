import React, { useState } from "react";
import { Input } from "@/components/ui/input";
import useMeasurementUnit from "@/components/hooks/useMeasurementUnit";
import LengthField from "@/components/units/LengthField";
import { formatLengthValue, lengthDraftPattern } from "@/components/utils/measurementUnits";

/**
 * A length input for a height that:
 * - Takes and returns METRES (canonical); shows and accepts the project's unit
 * - Displays the value at true 1 mm resolution when not focused
 * - Allows normal free-form editing while focused
 * - Never changes the stored/internal value precision
 */
export default function HeightInput({ value, onChange, className = "", style, disabled = false }) {
  const { unit, imperial, parse } = useMeasurementUnit();
  const [draft, setDraft] = useState(null); // null = not focused

  const shown = Number.isFinite(Number(value)) && value !== "" && value != null
    ? formatLengthValue(value, unit)
    : "";
  const displayValue = draft !== null ? draft : shown;

  // Feet and inches are one entry in several parts. Committing every keystroke
  // would briefly set the height to "3 feet" on the way to 3' 6", so the
  // completed entry is committed once.
  if (imperial) {
    return (
      <LengthField valueM={value} unit={unit} onCommitM={onChange} allowEmpty={false} allowNonPositive
        disabled={disabled} className={`${className} px-1`} style={style} />
    );
  }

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
import React from "react";
import { Input } from "@/components/ui/input";
import {
  formatLengthValue,
  isDisplayedReading,
  isImperialUnit,
  parseLengthInput,
  lengthDraftPattern,
} from "@/components/utils/measurementUnits";

// Text input for ONE linear dimension. Canonical value is metres (`valueM`);
// the field shows/accepts the chosen unit and converts only at this boundary.
// The display is always re-derived from the canonical metres value, so switching
// unit repeatedly can never accumulate rounding.
//
// onCommitM(metres | null) fires on blur/Enter when the parsed canonical value
// actually changed. null means the field was cleared.
export default function LengthField({
  id,
  valueM,
  unit,
  onCommitM,
  onDraftM,
  disabled,
  precisionM = 0.001,
  allowEmpty = true,
  allowNonPositive = false,
  style,
  className,
  placeholder,
}) {
  const shown = valueM == null || valueM === "" ? "" : formatLengthValue(valueM, unit);
  const [draft, setDraft] = React.useState(shown);
  const [editing, setEditing] = React.useState(false);

  React.useEffect(() => {
    if (!editing) setDraft(shown);
  }, [shown, editing]);

  const commit = () => {
    setEditing(false);
    onDraftM?.(undefined);
    const text = String(draft).trim();
    // Untouched field: never re-commit a display-rounded value over precise geometry.
    if (text === shown) return;
    if (text === "" || text === ".") {
      if (allowEmpty && (valueM != null && valueM !== "")) onCommitM(null);
      setDraft(shown);
      return;
    }
    const parsed = parseLengthInput(text, unit, { precisionM, allowNonPositive });
    // Repeating the displayed reading is not a dimensional edit. This is what
    // stops a rounded imperial reading, retyped or re-focused, from overwriting
    // the authoritative metric dimension it was derived from.
    const unchanged = parsed === null || (shown !== "" && isDisplayedReading(parsed, valueM, unit));
    if (!unchanged) onCommitM(parsed);
    else setDraft(shown);
  };

  // Clear feedback while an entry cannot be read, without changing layout. The
  // previous valid dimension is never damaged: nothing is committed on blur.
  const unreadable = String(draft).trim() !== ""
    && String(draft) !== shown
    && parseLengthInput(draft, unit, { precisionM, allowNonPositive }) === null;

  return (
    <Input
      id={id}
      type="text"
      inputMode={isImperialUnit(unit) ? "text" : "decimal"}
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
      value={draft}
      disabled={disabled}
      placeholder={placeholder}
      className={className}
      style={unreadable ? { ...style, borderColor: "#B42318" } : style}
      aria-invalid={unreadable || undefined}
      onFocus={() => setEditing(true)}
      onChange={(e) => {
        const raw = e.target.value;
        if (!lengthDraftPattern(unit).test(raw)) return;
        setDraft(raw);
        if (onDraftM) {
          // Preview only. Never round-trip a displayed approximation over stored metres.
          const parsed = parseLengthInput(raw, unit, { precisionM, allowNonPositive });
          onDraftM(parsed != null && shown !== "" && isDisplayedReading(parsed, valueM, unit) ? valueM : parsed);
        }
      }}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
    />
  );
}
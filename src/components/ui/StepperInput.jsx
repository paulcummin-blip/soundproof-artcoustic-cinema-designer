"use client";

import React from 'react';
import { formatDisplayValue, formatLengthValue, isDisplayedReading, isImperialUnit, lengthDraftPattern, parseLengthInput } from '@/components/utils/measurementUnits';

/**
 * StepperInput — engineering-style numeric input with ▲▼ stepper arrows.
 * Matches the style used for Lens X / Y / Z, Ear Height, Platform Height.
 *
 * Props:
 *   value       — current numeric value (number)
 *   onChange    — called with new numeric value on every change
 *   step        — increment/decrement step (default 0.01)
 *   min         — minimum allowed value (optional)
 *   max         — maximum allowed value (optional)
 *   readOnly    — if true, input is read-only (steppers still work)
 *   decimals    — display decimal places (default 2)
 *   className   — extra classes for the input
 *   disabled    — disables both steppers and input
 *   highlighted — the field is showing a MOVEMENT: the value turns bold
 *                 Artcoustic dark green behind the field's own thin green
 *                 border, and the field is never dimmed while it is shown
 *   onFocus     — forwarded to the input: movement begins or continues
 *   onBlur      — forwarded to the input: movement has stopped
 */
export default function StepperInput({
  lengthUnit = null,
  ordinaryLengthDisplay = false,
  value,
  onChange,
  step = 0.01,
  min = -Infinity,
  max = Infinity,
  readOnly = false,
  decimals = 2,
  className = '',
  disabled = false,
  placeholder = '',
  highlighted = false,
  onFocus = null,
  onBlur = null,
}) {
  const [draft, setDraft] = React.useState(null); // null = use value prop

  const clamp = (v) => Math.max(min, Math.min(max, v));
  // Length mode (lengthUnit set): value / min / max / step are METRES (canonical);
  // the field shows and accepts the project's unit at true 1 mm resolution.
  // Otherwise the original behaviour is unchanged.
  const round = (v) => (lengthUnit
    ? Number((Math.round(v / 0.001) * 0.001).toFixed(6))
    : Math.round(v / step) * step); // avoid float drift

  const formatReading = (v) => ordinaryLengthDisplay
    ? formatDisplayValue(v, lengthUnit)
    : formatLengthValue(v, lengthUnit);
  const displayValue = draft !== null
    ? draft
    : (Number.isFinite(value)
      ? (lengthUnit ? formatReading(value) : value.toFixed(decimals))
      : '');

  const handleChange = (e) => {
    if (readOnly) return;
    const raw = e.target.value;
    // Allow partial typing
    const allowed = lengthUnit
      ? (isImperialUnit(lengthUnit)
        // Feet and inches, fractions and typographic primes are valid typing.
        ? lengthDraftPattern(lengthUnit).test(raw)
        : /^-?\d*[.,]?\d*$/.test(raw))
      : /^-?\d*\.?\d*$/.test(raw);
    if (allowed || raw === '') {
      setDraft(raw);
    }
  };

  const commitDraft = () => {
    if (draft === null) return;
    if (lengthUnit) {
      const parsed = parseLengthInput(draft, lengthUnit, { allowNonPositive: true });
      // Repeating the displayed reading is not a dimensional edit: focusing a
      // field, retyping the shown imperial reading or tabbing through it must
      // never rewrite the authoritative metric dimension.
      const sameOrdinaryReading = ordinaryLengthDisplay && Number.isFinite(value)
        && parsed === parseLengthInput(formatReading(value), lengthUnit, { allowNonPositive: true });
      if (parsed !== null && !sameOrdinaryReading && !(Number.isFinite(value) && isDisplayedReading(parsed, value, lengthUnit))) {
        onChange(clamp(round(parsed)));
      }
      setDraft(null);
      return;
    }
    const parsed = parseFloat(draft);
    if (Number.isFinite(parsed)) {
      onChange(clamp(round(parsed)));
    } else {
      // Revert to current value
    }
    setDraft(null);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') commitDraft();
    if (e.key === 'ArrowUp') { e.preventDefault(); step_(1); }
    if (e.key === 'ArrowDown') { e.preventDefault(); step_(-1); }
  };

  const step_ = (dir) => {
    if (disabled || readOnly || typeof onChange !== 'function') return;
    const current = Number.isFinite(value) ? value : 0;
    const next = clamp(round(current + dir * step));
    setDraft(null);
    onChange(next);
  };

  return (
    <div className={`relative flex items-stretch ${disabled && !highlighted ? 'opacity-50' : ''}`}>
      <input
        type="text"
        inputMode={isImperialUnit(lengthUnit) ? 'text' : 'decimal'}
        value={displayValue}
        onChange={handleChange}
        onFocus={onFocus || undefined}
        onBlur={(e) => { commitDraft(); if (onBlur) onBlur(e); }}
        onKeyDown={handleKeyDown}
        readOnly={readOnly}
        disabled={disabled}
        placeholder={placeholder}
        className={[
          'w-full rounded-md border px-3 py-1.5 text-sm',
          'border-[#DCDBD6] text-[#1B1A1A]',
          readOnly ? 'bg-[#F8F8F7]' : 'bg-white',
          'focus:outline-none focus:ring-1 focus:ring-[#213428]',
          'transition-colors duration-500 ease-out',
          'pr-7', // leave room for stepper buttons
          className,
        ].filter(Boolean).join(' ')}
        style={{
          cursor: readOnly ? 'default' : undefined,
          // The movement cue, on the field's own border: bold Artcoustic dark
          // green. Nothing is boxed and no outline is added.
          color: highlighted ? '#213428' : undefined,
          fontWeight: highlighted ? 700 : 400,
          borderColor: highlighted ? '#213428' : undefined,
        }}
      />
      {/* Stepper buttons — stacked vertically on right edge */}
      <div className="absolute right-0 top-0 bottom-0 flex flex-col border-l border-[#DCDBD6]" style={{ width: 22 }}>
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          onMouseDown={(e) => { e.preventDefault(); step_(1); }}
          className="flex-1 flex items-center justify-center hover:bg-[#F0EFEA] active:bg-[#E8E6DF] transition-colors"
          style={{ fontSize: 8, color: '#625143', borderBottom: '1px solid #DCDBD6', borderRadius: '0 6px 0 0' }}
          aria-label="Increase"
        >
          ▲
        </button>
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          onMouseDown={(e) => { e.preventDefault(); step_(-1); }}
          className="flex-1 flex items-center justify-center hover:bg-[#F0EFEA] active:bg-[#E8E6DF] transition-colors"
          style={{ fontSize: 8, color: '#625143', borderRadius: '0 0 6px 0' }}
          aria-label="Decrease"
        >
          ▼
        </button>
      </div>
    </div>
  );
}
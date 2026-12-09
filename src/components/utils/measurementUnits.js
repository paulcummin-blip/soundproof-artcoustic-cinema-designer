// measurementUnits.js
//
// Single shared conversion + formatting utility for the project measurement
// preference. Metres are the sole canonical internal unit for ALL physical
// geometry and engineering calculation. mm / cm / m are presentation-only:
// values are converted at the input and display boundaries and nothing here is
// ever written back into geometry except the parsed result of an explicit edit.
//
// Metric only. Hz, dB, ms, degrees, m² / m³ and screen diagonals are NOT linear
// design dimensions and never pass through this module.

export const MEASUREMENT_UNITS = ["mm", "cm", "m"];
export const DEFAULT_MEASUREMENT_UNIT = "m";

// Exact metric factors (metres per display unit's reciprocal).
const PER_METRE = { mm: 1000, cm: 100, m: 1 };

// Display precision (decimal places). Each is exactly the canonical 1 mm
// resolution (1 mm = 0.1 cm = 0.001 m) so display never hides a physically
// meaningful difference. Trailing zeros are trimmed (4.5 m, 707.5 cm, 7075 mm).
const DISPLAY_DP = { mm: 0, cm: 1, m: 3 };

export function normaliseMeasurementUnit(value) {
  return MEASUREMENT_UNITS.includes(value) ? value : DEFAULT_MEASUREMENT_UNIT;
}

export function isMeasurementUnit(value) {
  return MEASUREMENT_UNITS.includes(value);
}

/** Metres -> numeric value in the display unit (unrounded). */
export function metresToUnit(metres, unit) {
  const n = Number(metres);
  if (!Number.isFinite(n)) return null;
  return n * PER_METRE[normaliseMeasurementUnit(unit)];
}

/** Display-unit value -> metres (unrounded). */
export function unitToMetres(value, unit) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return n / PER_METRE[normaliseMeasurementUnit(unit)];
}

const trimZeros = (s) => (s.includes(".") ? s.replace(/\.?0+$/, "") : s);

/** Metres -> plain display number string in the unit (no unit suffix). */
export function formatLengthValue(metres, unit) {
  const u = normaliseMeasurementUnit(unit);
  const v = metresToUnit(metres, u);
  if (v === null) return "";
  return trimZeros(v.toFixed(DISPLAY_DP[u]));
}

/** Metres -> "4.52 m" / "452 cm" / "4520 mm". */
export function formatLength(metres, unit) {
  const s = formatLengthValue(metres, unit);
  return s === "" ? "" : `${s} ${normaliseMeasurementUnit(unit)}`;
}

/**
 * Drawing annotation text. Metres keep the established fixed two-decimal
 * drawing style ("4.50 m") and only add the third decimal when the stored
 * dimension genuinely has millimetre detail ("7.075 m"); cm / mm use the
 * shared display precision.
 */
export function formatDrawingLength(metres, unit) {
  if (normaliseMeasurementUnit(unit) === "m") {
    const n = Number(metres);
    if (!Number.isFinite(n)) return "";
    const two = n.toFixed(2);
    return `${Math.abs(Number(two) - n) < 0.0005 ? two : n.toFixed(3)} m`;
  }
  return formatLength(metres, unit);
}

/**
 * Signed variant for offsets/deltas: always shows the sign for non-zero values.
 */
export function formatSignedLength(metres, unit) {
  const s = formatLengthValue(metres, unit);
  if (s === "") return "";
  const n = Number(s);
  return `${n > 0 ? "+" : ""}${s} ${normaliseMeasurementUnit(unit)}`;
}

/**
 * Parse user input typed in `unit` into canonical metres, rounded to
 * `precisionM` (default 1 mm). Returns null for empty / non-numeric / <= 0
 * (unless allowNonPositive). Accepts a decimal comma.
 *
 * Rounding is done in integer units of precisionM so equivalent inputs in
 * mm, cm and m resolve to the identical canonical value.
 */
export function parseLengthInput(raw, unit, { precisionM = 0.001, allowNonPositive = false } = {}) {
  if (raw == null) return null;
  const str = String(raw).trim().replace(",", ".");
  if (!str || str === "." || str === "-") return null;
  const num = Number(str);
  if (!Number.isFinite(num)) return null;
  const metres = unitToMetres(num, unit);
  if (metres === null) return null;
  if (!allowNonPositive && metres <= 0) return null;
  const steps = Math.round(metres / precisionM + 1e-9);
  // Re-derive from the integer step count to avoid binary float residue.
  return Number((steps * precisionM).toFixed(6));
}

/** Input step in the display unit equivalent to `stepM` metres. */
export function lengthStepInUnit(stepM, unit) {
  const v = metresToUnit(stepM, unit);
  return v === null ? null : Number(v.toFixed(6));
}

/** Allowed typing pattern for a draft field in this unit. */
export function lengthDraftPattern(unit) {
  return normaliseMeasurementUnit(unit) === "mm" ? /^\d*\.?\d*$/ : /^\d*[.,]?\d*$/;
}
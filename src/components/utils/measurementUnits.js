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

// Exact metric factors (display units per metre).
const PER_METRE = { mm: 1000, cm: 100, m: 1 };

// Two precisions, both presentation-only:
//  - INPUT precision (formatLengthValue / formatPreciseLength): true 1 mm
//    resolution (7075 mm = 707.5 cm = 7.075 m), trailing zeros trimmed. Used by
//    editable fields and precision-critical installation dimensions.
//  - ORDINARY display (formatLength / formatDrawingLength): whole mm, whole cm,
//    two-decimal metres ("1000 mm", "100 cm", "1.00 m") for drawing annotations
//    and read-outs. Display rounding never touches stored geometry.
const INPUT_DP = { mm: 0, cm: 1, m: 3 };
const ORDINARY_DP = { mm: 0, cm: 0, m: 2 };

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

/** Metres -> plain INPUT-precision number string in the unit (no suffix). */
export function formatLengthValue(metres, unit) {
  const u = normaliseMeasurementUnit(unit);
  const v = metresToUnit(metres, u);
  if (v === null) return "";
  return trimZeros(v.toFixed(INPUT_DP[u]));
}

/** Metres -> ORDINARY display number string (no suffix): "1000" / "100" / "1.00". */
export function formatDisplayValue(metres, unit) {
  const u = normaliseMeasurementUnit(unit);
  const v = metresToUnit(metres, u);
  if (v === null) return "";
  const s = v.toFixed(ORDINARY_DP[u]);
  return /^-0(\.0+)?$/.test(s) ? s.slice(1) : s;
}

/** Metres -> ordinary display with suffix: "1.00 m" / "100 cm" / "1000 mm". */
export function formatLength(metres, unit) {
  const s = formatDisplayValue(metres, unit);
  return s === "" ? "" : `${s} ${normaliseMeasurementUnit(unit)}`;
}

/** Metres -> true 1 mm precision with suffix: "7.075 m" / "707.5 cm" / "7075 mm". */
export function formatPreciseLength(metres, unit) {
  const s = formatLengthValue(metres, unit);
  return s === "" ? "" : `${s} ${normaliseMeasurementUnit(unit)}`;
}

/** Drawing annotation text: the same ordinary display standard. */
export function formatDrawingLength(metres, unit) {
  return formatLength(metres, unit);
}

/**
 * Signed variant for offsets/deltas: always shows the sign for non-zero values.
 */
export function formatSignedLength(metres, unit) {
  const s = formatDisplayValue(metres, unit);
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

/**
 * Re-express the linear distances written inside a presentation sentence
 * ("Move the subwoofers 250 mm towards the front wall", "2.60 m from the wall")
 * in the project's unit. Presentation only: it rewrites display text, never
 * geometry. Distances already in the target unit are left exactly as written,
 * so a metres project's existing wording is unchanged. Converted values keep
 * true 1 mm precision (a movement instruction must not be rounded).
 *
 * Only numbers directly followed by mm / cm / m are touched. Units such as m²,
 * m³, ms, m/s, Hz and dB are never matched.
 */
const LENGTH_TOKEN = /(?<![A-Za-z0-9.])(-?\d+(?:\.\d+)?)(\s?)(mm|cm|m)(?![A-Za-z0-9²³/])/g;
export function localiseLengthText(text, unit) {
  if (typeof text !== "string" || text === "") return text;
  const target = normaliseMeasurementUnit(unit);
  return text.replace(LENGTH_TOKEN, (match, num, _gap, from) => {
    if (from === target) return match;
    const metres = unitToMetres(num, from);
    const out = formatPreciseLength(metres, target);
    return out === "" ? match : out;
  });
}

/**
 * localiseLengthText applied to every string inside a plain view-model object
 * or array. Presentation only. Numbers, booleans, functions, class instances
 * and everything that is not a plain object / array are returned untouched,
 * and any branch whose strings do not change keeps its identity (structural
 * sharing), so numeric evidence, fingerprints and identity comparisons are
 * never altered.
 */
export function localiseLengthDeep(value, unit, depth = 0, seen = new WeakSet()) {
  if (typeof value === "string") return localiseLengthText(value, unit);
  if (value === null || typeof value !== "object" || depth > 12) return value;
  const proto = Object.getPrototypeOf(value);
  const plain = Array.isArray(value) || proto === Object.prototype || proto === null;
  if (!plain || seen.has(value)) return value;
  seen.add(value);
  if (Array.isArray(value)) {
    let changed = false;
    const next = value.map((item) => {
      const out = localiseLengthDeep(item, unit, depth + 1, seen);
      if (out !== item) changed = true;
      return out;
    });
    return changed ? next : value;
  }
  let changed = false;
  const next = {};
  for (const key of Object.keys(value)) {
    const out = localiseLengthDeep(value[key], unit, depth + 1, seen);
    if (out !== value[key]) changed = true;
    next[key] = out;
  }
  return changed ? next : value;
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

/**
 * Metres[] -> one compact dimension statement at true 1 mm precision with a single
 * trailing unit: formatLengthList([7.29, 5.18, 2.8], "cm") -> "729 × 518 × 280 cm".
 * Returns "" when any value is not a finite number. Presentation only.
 */
export function formatLengthList(metresList, unit, separator = " × ") {
  const u = normaliseMeasurementUnit(unit);
  if (!Array.isArray(metresList) || metresList.length === 0) return "";
  const parts = metresList.map((m) => formatLengthValue(m, u));
  return parts.some((p) => p === "") ? "" : `${parts.join(separator)} ${u}`;
}
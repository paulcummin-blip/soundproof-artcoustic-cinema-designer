// measurementUnits.js
//
// Single shared conversion + formatting utility for the project measurement
// preference. Metres are the sole canonical internal unit for ALL physical
// geometry and engineering calculation. mm / cm / m are presentation-only:
// values are converted at the input and display boundaries and nothing here is
// ever written back into geometry except the parsed result of an explicit edit.
//
// ADI-INT-01A. `ft` is the imperial system (feet and inches). It is available
// only to territories authorised by the central territory measurement policy
// (base44/shared/international/territoryMeasurement.js), which the server
// enforces; the exact conversion constants live in imperialMeasurement.js.
// Hz, dB, ms, degrees, m² / m³ and screen diagonals are NOT linear design
// dimensions and never pass through this module.

import {
  IMPERIAL_UNIT,
  formatImperial,
  parseImperialDimension,
  roundMetresToWholeMillimetre,
} from "./imperialMeasurement.js";

export const MEASUREMENT_UNITS = ["mm", "cm", "m"];
export const DEFAULT_MEASUREMENT_UNIT = "m";
export { IMPERIAL_UNIT };
/** Every unit this authority can display, including the imperial system. */
export const ALL_MEASUREMENT_UNITS = [...MEASUREMENT_UNITS, IMPERIAL_UNIT];

// Exact metric factors (display units per metre).
const PER_METRE = { mm: 1000, cm: 100, m: 1 };
// 1 ft = 304.8 mm exactly.
const METRES_PER_FOOT = 0.3048;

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
  if (value === IMPERIAL_UNIT) return IMPERIAL_UNIT;
  return MEASUREMENT_UNITS.includes(value) ? value : DEFAULT_MEASUREMENT_UNIT;
}

/** A metric display sub-unit (mm / cm / m). Imperial is not a Project sub-unit. */
export function isMeasurementUnit(value) {
  return MEASUREMENT_UNITS.includes(value);
}

export function isImperialUnit(value) {
  return value === IMPERIAL_UNIT;
}

/** Metres -> numeric value in the display unit (unrounded). */
export function metresToUnit(metres, unit) {
  const n = Number(metres);
  if (!Number.isFinite(n)) return null;
  const u = normaliseMeasurementUnit(unit);
  if (u === IMPERIAL_UNIT) return n / METRES_PER_FOOT;
  return n * PER_METRE[u];
}

/** Display-unit value -> metres (unrounded). */
export function unitToMetres(value, unit) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  const u = normaliseMeasurementUnit(unit);
  if (u === IMPERIAL_UNIT) return n * METRES_PER_FOOT;
  return n / PER_METRE[u];
}

/**
 * The display unit for a designer. ADI-INT-01A: the personal measurement system
 * decides whether dimensions are shown in imperial; otherwise the project's
 * metric sub-unit applies. Presentation only: no geometry is affected.
 */
export function resolveDisplayUnit({ system, metricUnit } = {}) {
  return system === "imperial" ? IMPERIAL_UNIT : normaliseMeasurementUnit(metricUnit);
}

const trimZeros = (s) => (s.includes(".") ? s.replace(/\.?0+$/, "") : s);

/**
 * Metres -> plain INPUT-precision number string in the unit (no suffix).
 * Imperial returns the architectural form ("20' 6""), whose marks are its unit.
 */
export function formatLengthValue(metres, unit) {
  const u = normaliseMeasurementUnit(unit);
  if (u === IMPERIAL_UNIT) return formatImperial(metres);
  const v = metresToUnit(metres, u);
  if (v === null) return "";
  return trimZeros(v.toFixed(INPUT_DP[u]));
}

/** Metres -> ORDINARY display number string (no suffix): "1000" / "100" / "1.00". */
export function formatDisplayValue(metres, unit) {
  const u = normaliseMeasurementUnit(unit);
  if (u === IMPERIAL_UNIT) return formatImperial(metres);
  const v = metresToUnit(metres, u);
  if (v === null) return "";
  const s = v.toFixed(ORDINARY_DP[u]);
  return /^-0(\.0+)?$/.test(s) ? s.slice(1) : s;
}

/** Metres -> ordinary display with suffix: "1.00 m" / "100 cm" / "1000 mm" / 20' 6" */
export function formatLength(metres, unit) {
  const u = normaliseMeasurementUnit(unit);
  if (u === IMPERIAL_UNIT) return formatImperial(metres);
  const s = formatDisplayValue(metres, u);
  return s === "" ? "" : `${s} ${u}`;
}

/** Metres -> true 1 mm precision with suffix: "7.075 m" / "707.5 cm" / "7075 mm". */
export function formatPreciseLength(metres, unit) {
  const u = normaliseMeasurementUnit(unit);
  if (u === IMPERIAL_UNIT) return formatImperial(metres);
  const s = formatLengthValue(metres, u);
  return s === "" ? "" : `${s} ${u}`;
}

/** Drawing annotation text: the same ordinary display standard. */
export function formatDrawingLength(metres, unit) {
  return formatLength(metres, unit);
}

/**
 * Signed variant for offsets/deltas: always shows the sign for non-zero values.
 */
export function formatSignedLength(metres, unit) {
  const u = normaliseMeasurementUnit(unit);
  if (u === IMPERIAL_UNIT) {
    const s = formatImperial(metres);
    if (s === "" || s === '0"') return s;
    return s.startsWith("-") ? s : `+${s}`;
  }
  const s = formatDisplayValue(metres, u);
  if (s === "") return "";
  const n = Number(s);
  return `${n > 0 ? "+" : ""}${s} ${u}`;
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
  const u = normaliseMeasurementUnit(unit);
  if (u === IMPERIAL_UNIT) {
    // Feet and inches, fractions, or an explicitly labelled metric measurement.
    // A malformed or ambiguous entry parses to null and is never guessed at.
    const parsed = parseImperialDimension(raw, {
      allowNegative: allowNonPositive,
      defaultUnit: IMPERIAL_UNIT,
    });
    if (!parsed.ok) return null;
    const imperialMetres = parsed.metres;
    if (!allowNonPositive && imperialMetres <= 0) return null;
    // ADI-INT-01A Amendment 1: a user-entered physical dimension is committed at
    // whole-millimetre resolution, rounded once after the complete conversion.
    return roundMetresToWholeMillimetre(imperialMetres);
  }
  const str = String(raw).trim().replace(",", ".");
  if (!str || str === "." || str === "-") return null;
  const num = Number(str);
  if (!Number.isFinite(num)) return null;
  const metres = unitToMetres(num, u);
  if (metres === null) return null;
  if (!allowNonPositive && metres <= 0) return null;
  const steps = Math.round(metres / precisionM + 1e-9);
  // Re-derive from the integer step count to avoid binary float residue.
  return Number((steps * precisionM).toFixed(6));
}

/**
 * Whether a parsed entry only repeats the reading the field already shows for
 * `valueM`, in any equivalent form. Such an entry is not a dimensional edit, so
 * it must never replace the authoritative dimension the reading was derived
 * from. A different dimension is an edit even when it rounds to the same
 * displayed reading (3748 mm typed over a stored 3747 mm).
 */
export function isDisplayedReading(parsedM, valueM, unit) {
  return parsedM === Number(valueM)
    || parsedM === parseLengthInput(formatLengthValue(valueM, unit), unit, { allowNonPositive: true });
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

// Imperial drafts may contain feet and inch marks, fractions, typographic
// primes and an explicitly labelled metric measurement. Permissive while typing;
// parseLengthInput decides on commit.
const IMPERIAL_DRAFT_PATTERN = /^-?[\d\s'′’‘`´"″”“.,\/a-zA-Z½¼¾⅛⅜⅝⅞]*$/;

/** Allowed typing pattern for a draft field in this unit. */
export function lengthDraftPattern(unit) {
  const u = normaliseMeasurementUnit(unit);
  if (u === IMPERIAL_UNIT) return IMPERIAL_DRAFT_PATTERN;
  return u === "mm" ? /^\d*\.?\d*$/ : /^\d*[.,]?\d*$/;
}

/**
 * Metres[] -> one compact dimension statement at true 1 mm precision with a single
 * trailing unit: formatLengthList([7.29, 5.18, 2.8], "cm") -> "729 × 518 × 280 cm".
 * Returns "" when any value is not a finite number. Presentation only.
 */
export function formatLengthList(metresList, unit, separator = " × ") {
  const u = normaliseMeasurementUnit(unit);
  if (!Array.isArray(metresList) || metresList.length === 0) return "";
  if (u === IMPERIAL_UNIT) {
    // Each imperial part carries its own marks, so no trailing unit is added.
    const imperial = metresList.map((m) => formatImperial(m));
    return imperial.some((p) => p === "") ? "" : imperial.join(separator);
  }
  const parts = metresList.map((m) => formatLengthValue(m, u));
  return parts.some((p) => p === "") ? "" : `${parts.join(separator)} ${u}`;
}
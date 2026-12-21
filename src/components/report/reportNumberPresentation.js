/**
 * reportNumberPresentation.js
 * ---------------------------
 * REPORT-05B. The Technical Report's permanent numerical presentation rule:
 * every viewing angle, every other angle and every dB RESULT is stated as a
 * whole number.
 *
 *   57.5° – 57.5°   →  58°
 *   57.5° – 62.3°   →  58° – 62°
 *   105.4 dB        →  105 dB
 *
 * Where both rounded range endpoints are identical, a single value is stated.
 * Rounding is conventional (half away from zero) and is PRESENTATION ONLY: the
 * published full-precision value stays the authority for every calculation,
 * classification and RP22 / RP23 performance level, and nothing here ever feeds a
 * rounded number back into the engineering.
 *
 * Formal RP22 / RP23 criteria (the L1–L4 thresholds and the parameter reference
 * text) are published requirements, not results. They are never passed through
 * this module, so a requirement such as "≤ 1.5 dB" is never restated as "≤ 2 dB".
 *
 * Pure: no React, no DOM.
 */

const MINUS = '\u2212';
const DASHES = '(?:\\u2013|\\u2014|-|to)';
const NUMBER = '(\\d+(?:\\.\\d+)?)';
const UNIT = '(°|dB[A-Z]?)(?![A-Za-z])';

/** Whole-number rounding, half away from zero. Null when the value is not a number. */
export function roundWhole(value) {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return null;
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  const whole = Math.sign(number) * Math.round(Math.abs(number));
  return whole === 0 ? 0 : whole;
}

/** One angle in whole degrees: 57.5 → "58°". */
export function formatReportAngle(value, fallback = '—') {
  const whole = roundWhole(value);
  return whole === null ? fallback : `${whole}°`;
}

/**
 * A range of angles in whole degrees. Identical rounded endpoints state one value:
 * (57.5, 57.5) → "58°", (57.5, 62.3) → "58° – 62°".
 */
export function formatReportAngleRange(low, high, fallback = '—') {
  const first = roundWhole(low);
  const second = roundWhole(high);
  if (first === null && second === null) return fallback;
  if (first === null || second === null || first === second) return `${first ?? second}°`;
  return `${Math.min(first, second)}° – ${Math.max(first, second)}°`;
}

/** One dB value in whole decibels: 105.4 → "105 dB". */
export function formatReportDb(value, { unit = 'dB', fallback = '—' } = {}) {
  const whole = roundWhole(value);
  return whole === null ? fallback : `${whole} ${unit}`;
}

function wholeText(sign, digits) {
  const whole = roundWhole(digits);
  if (whole === 0) return '0';
  return `${sign}${whole}`;
}

/**
 * Normalises numbers inside an already-formatted result string. Only a number
 * that carries an angle or dB unit is touched; every other figure (metres, Hz,
 * counts, quantities, model names) is left exactly as written.
 *
 * @param {*} text any displayed value; non-strings are returned unchanged
 */
export function presentReportNumbers(text) {
  if (typeof text !== 'string' || text === '') return text;

  // Angle ranges: "57.5° – 62.3°" (unit on both ends).
  let out = text.replace(
    new RegExp(`${NUMBER}\\s*°(\\s*${DASHES}\\s*)${NUMBER}\\s*°`, 'g'),
    (_all, a, middle, b) => {
      const first = roundWhole(a);
      const second = roundWhole(b);
      return first === second ? `${first}°` : `${first}°${middle}${second}°`;
    },
  );

  // dB ranges: "100.2 – 105.4 dB" (unit once, on the second number).
  out = out.replace(
    new RegExp(`${NUMBER}(\\s*${DASHES}\\s*)${NUMBER}(\\s*dB[A-Z]?)(?![A-Za-z])`, 'g'),
    (all, a, middle, b, unit) => {
      if (!a.includes('.') && !b.includes('.')) return all;
      const first = roundWhole(a);
      const second = roundWhole(b);
      return first === second ? `${first}${unit}` : `${first}${middle}${second}${unit}`;
    },
  );

  // Single values: "57.5°", "105.4 dB", "±1.5 dB", "−9.8 dBC".
  return out.replace(
    new RegExp(`([-${MINUS}+\\u00B1]?)${NUMBER}(\\s*)${UNIT}`, 'g'),
    (all, sign, digits, space, unit) => (digits.includes('.')
      ? `${wholeText(sign, digits)}${space}${unit}`
      : all),
  );
}

/**
 * ADI-WRITER-02. The same whole-decibel rule, applied to COMMERCIAL prose.
 *
 * A generated narrative states a predicted output capability in the writer's own
 * sentence, so it never passes through the assessment formatters above. This
 * function normalises the dB figures inside that prose and touches nothing else:
 * an angle, a distance, a frequency, a count and a product identifier are left
 * exactly as written, because this rule is about decibels.
 *
 * It is presentation only. The stored narrative is never rewritten, the full
 * internal precision behind every assessment is untouched, and no rounded value is
 * ever read back into a calculation or a grade.
 *
 * @param {*} text any displayed commercial prose; non-strings are returned unchanged
 */
export function presentWholeDecibelFigures(text) {
  if (typeof text !== 'string' || text === '') return text;

  // A range whose unit appears once: "112 – 120.4 dB" keeps its shape, rounded.
  let out = text.replace(
    new RegExp(`${NUMBER}(\\s*${DASHES}\\s*)${NUMBER}(\\s*dB[A-Z]?)(?![A-Za-z])`, 'g'),
    (all, a, middle, b, unit) => {
      if (!a.includes('.') && !b.includes('.')) return all;
      const first = roundWhole(a);
      const second = roundWhole(b);
      return first === second ? `${first}${unit}` : `${first}${middle}${second}${unit}`;
    },
  );

  // Single values, signed or not: "120.37 dBC" → "120 dBC", "−8.4 dB" → "−8 dB".
  out = out.replace(
    new RegExp(`([-${MINUS}+\\u00B1]?)(\\d+(?:\\.\\d+)?)(\\s*)(dB[A-Z]?)(?![A-Za-z])`, 'g'),
    (all, sign, digits, space, unit) => (digits.includes('.')
      ? `${wholeText(sign, digits)}${space}${unit}`
      : all),
  );

  return out;
}

export default presentReportNumbers;
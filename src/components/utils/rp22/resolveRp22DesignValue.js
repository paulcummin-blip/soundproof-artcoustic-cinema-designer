/**
 * resolveRp22DesignValue.js
 * --------------------------------
 * Central Sound Proof design-value quantisation authority for RP22 parameters.
 *
 * Sound Proof predictive/commercial grading convention — NOT an RP22 rounding
 * requirement. Full-precision raw values are preserved internally for physics,
 * simulations, graphs, and diagnostics. This helper produces the DESIGN VALUE
 * used for Performance Level grading, ASDR, recommendations, and report display.
 *
 * Sound Proof uses practical design values; P19/P20 use whole-dB
 * flooring. Other parameter conventions are unchanged.
 *
 * Group A (whole-dB difference, lower is better):    P4, P6, P10    → Math.floor (1 dB)
 * Group B (whole-dB SPL capability, higher is better): P12, P13, P14 → Math.ceil  (1 dB)
 * Group C (±dB variance/deviation, lower is better):  P16, P17      → Math.floor(v*2)/2 (0.5 dB)
 * Group D (direct ±dB bass result/consistency):         P19, P20      → floor to whole dB (shared bass policy)
 * Group E (bass extension Hz, lower is better):         P18           → Math.floor (1 Hz)
 * All other parameters: unchanged (geometry, counts, booleans, presets).
 */

import { floorBassDeviation } from "./bassGradingAuthority.js";

export function resolveRp22DesignValue(paramId, rawValue) {
  if (!Number.isFinite(rawValue)) return null;
  const pid = Number(paramId);

  // Group A — whole-dB difference, lower is better: floor to 1 dB
  if (pid === 4 || pid === 6 || pid === 10) return Math.floor(rawValue);

  // Group B — whole-dB SPL capability, higher is better: ceil to 1 dB
  if (pid === 12 || pid === 13 || pid === 14) return Math.ceil(rawValue);

  // Group C — ±dB variance/deviation, lower is better: floor to 0.5 dB
  if (pid === 16 || pid === 17) return Math.floor(rawValue * 2) / 2;

  // Group D — shared P19/P20 whole-dB design grade.
  if (pid === 19 || pid === 20) return floorBassDeviation(rawValue);

  // Group E — bass extension Hz, lower is better: floor to 1 Hz
  if (pid === 18) return Math.floor(rawValue);

  // All other parameters: unchanged
  return rawValue;
}

/** P19/P20 absolute deviation; the next whole dB is never awarded early. */
export const floorP19P20Deviation = floorBassDeviation;
export const roundP19P20Deviation = floorP19P20Deviation;

export function formatP19P20DeviationText(value) {
  const designValue = floorP19P20Deviation(value);
  return designValue === null ? null : `±${designValue} dB`;
}

// A zero whole-dB bucket cannot establish perfectly flat bass. Keep the
// engineering grade, raw result and P20 presentation unchanged. This also
// handles frozen publications whose display field already contains ±0 dB.
export function formatP19Display(value, savedText = null) {
  const stated = value != null && typeof value !== 'boolean' && String(value).trim() !== '' && Number.isFinite(Number(value));
  if (stated && Math.abs(Number(value)) < 1) return '<1 dB';
  if (stated) return formatP19P20DeviationText(value);
  if (savedText != null && savedText !== '') {
    // Legacy frozen displays can contain decimals despite the current policy.
    return typeof savedText === 'string' ? savedText.replace(/±\s*(\d+(?:\.\d+)?)\s*dB/g, (_, raw) =>
      Number(raw) < 1 ? '<1 dB' : formatP19P20DeviationText(raw)) : savedText;
  }
  return null;
}

/**
 * P19/P20 change (improvement / worsening) as a whole number, keeping its sign.
 * Magnitude is rounded down so an improvement is never overstated.
 *   2.34 → 2      -1.21 → -1      0.4 → 0
 * For copy where a sub-1 dB change must stay visible, use the string form.
 */
export function floorP19P20Delta(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return Math.sign(number) * Math.floor(Math.abs(number));
}

/**
 * Text for a P19/P20 change, with no decimal in any case:
 *   "2 dB"   "-1 dB"   "under 1 dB" (when the change floors to zero)
 */
export function formatP19P20DeltaText(value) {
  const whole = floorP19P20Delta(value);
  if (whole === null) return null;
  return whole === 0 ? "under 1 dB" : `${whole} dB`;
}
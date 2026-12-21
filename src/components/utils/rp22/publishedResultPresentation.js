/**
 * publishedResultPresentation.js
 * ------------------------------
 * REPORT-07C.3 — the ONE rule for stating a published RP22 result.
 *
 * The engineering authority decides the design result, its precision, its
 * rounding, its assessment basis and its performance level. This module is the
 * only place a presentation consumer may turn that result into text, so no
 * surface can round, re-round, re-grade or reinterpret a published value on its
 * own.
 *
 * It delegates to the existing design-value authority (resolveRp22DesignValue):
 * lower-is-better deviation parameters are FLOORED — P19/P20 to the whole
 * decibel, P16/P17 to the half decibel — and a P19 result below one decibel
 * keeps its canonical "<1 dB" statement. It never grades, never recalculates,
 * and never converts a formatted display string back into a number.
 *
 * Pure: no React, no DOM, no side effects.
 */

import { formatP19Display, formatP19P20DeviationText } from "./resolveRp22DesignValue.js";

/** Parameter identity from an id (19) or a key ("p19"). */
export function publishedParameterId(parameterId) {
  const id = Number(String(parameterId ?? "").replace(/^p/i, ""));
  return Number.isFinite(id) ? id : null;
}

/**
 * The canonical text for a P19/P20 deviation, or null when the parameter is not
 * a deviation parameter (or carries no usable value).
 */
export function resolvePublishedDeviationText(parameterId, rawValue) {
  const id = publishedParameterId(parameterId);
  // No published value means no stated result. An absent value must never be
  // read as a zero deviation: the caller falls back to the publication's own
  // text instead, and a result is never invented.
  const stated = rawValue != null && rawValue !== "" && rawValue !== false
    && Number.isFinite(Number(rawValue));
  if (!stated) return null;
  if (id === 19) return formatP19Display(rawValue);
  if (id === 20) return formatP19P20DeviationText(rawValue);
  return null;
}

/**
 * A published result exactly as every consumer must state it.
 *
 * @param {number|string} parameterId RP22 parameter id or key.
 * @param {object} result
 * @param {*} result.rawValue full-precision published value (never rounded here)
 * @param {*} [result.statedText] the publication's own display text, used for
 *   every parameter the design-value authority does not quantise
 */
export function resolvePublishedResultText(parameterId, { rawValue, statedText = null } = {}) {
  const deviation = resolvePublishedDeviationText(parameterId, rawValue);
  if (deviation) return deviation;
  return statedText ?? null;
}

export default resolvePublishedResultText;
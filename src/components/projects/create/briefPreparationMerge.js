/**
 * briefPreparationMerge.js — BRIEF-02 (dealer interface, pure)
 * -------------------------------------------------------------
 * How the result of "Create Brief with ADI" is applied to the New Project form.
 *
 * - Brief wording from ADI is added to what the installer already has; their own
 *   wording is never replaced.
 * - A room measurement ADI established populates that one dimension field. A
 *   dimension the installer typed or corrected themselves is never overwritten by
 *   a later analysis. Dimensions ADI could not establish are left exactly as they are.
 * - Nothing else on the form (Dolby configuration, Target SPL, loudspeakers,
 *   seating, screens) is ever touched by preparation.
 *
 * No React, no SDK.
 */

export const DIMENSION_FORM_KEYS = Object.freeze({
  length: 'room_length',
  width: 'room_width',
  height: 'room_height',
});

const LABEL = Object.freeze({ length: 'Length', width: 'Width', height: 'Height' });

/** Append new brief wording to the installer's existing wording, never duplicating it. */
export function mergeBriefAdditions(existing, additions) {
  const next = { ...(existing || {}) };
  for (const [key, value] of Object.entries(additions || {})) {
    if (typeof value !== 'string' || !value.trim()) continue;
    const current = typeof next[key] === 'string' ? next[key] : '';
    if (!current.trim()) next[key] = value;
    else if (!current.toLowerCase().includes(value.trim().toLowerCase())) next[key] = `${current}\n${value}`;
  }
  return next;
}

/**
 * Apply extracted room dimensions to the form.
 *
 * @param {object} args
 * @param {object} args.form      current form values (room_* hold metre strings)
 * @param {object} args.sources   per-dimension origin: 'manual' | 'adi' (absent = empty/untouched)
 * @param {object} args.dimensions result.dimensions: { length: {metres, quote, kind}, ... }
 * @returns {{formPatch: object, sources: object, evidence: object, applied: string[]}}
 */
export function applyExtractedDimensions({ form, sources, dimensions }) {
  const formPatch = {};
  const nextSources = { ...(sources || {}) };
  const evidence = {};
  const applied = [];
  for (const field of Object.keys(DIMENSION_FORM_KEYS)) {
    const found = dimensions?.[field];
    if (!found || !Number.isFinite(found.metres) || found.metres <= 0) continue;
    if (nextSources[field] === 'manual') continue; // a deliberate correction always survives
    const key = DIMENSION_FORM_KEYS[field];
    const text = String(found.metres);
    evidence[field] = { quote: found.quote || '', kind: found.kind || '' };
    nextSources[field] = 'adi';
    if (String(form?.[key] ?? '') !== text) {
      formPatch[key] = text;
      applied.push(field);
    }
  }
  return { formPatch, sources: nextSources, evidence, applied };
}

/** A dimension the dealer entered or changed by hand. */
export function markManual(sources, field) {
  return { ...(sources || {}), [field]: 'manual' };
}

const metresText = (m) => (Number.isFinite(m) ? `${Math.round(m * 1000) / 1000} m` : '');

/** Plain-words explanation of a measurement ADI would not use. */
export function describeDimensionReview(entry) {
  const label = LABEL[entry?.field] || 'Dimension';
  const candidate = metresText(entry?.candidate_m);
  switch (entry?.reason) {
    case 'ambiguous':
      return `${label}: the correspondence does not make clear which measurement this is${candidate ? ` (${candidate} mentioned)` : ''}. Left blank for you to enter.`;
    case 'conflict':
      return `${label}: different figures are given and nothing clearly replaces one of them. Left blank for you to enter.`;
    case 'structural_only':
      return `${label}: only a structural or pre-finish size is given. Left blank until the finished size is known.`;
    case 'not_room':
      return `${label}: the figure found describes something other than this room (a screen, distance, furniture or another room). Left blank.`;
    case 'implausible':
      return `${label}: ${candidate || 'the figure given'} is outside a realistic room size. Please check it and enter it yourself.`;
    case 'unverified':
      return `${label}: the figure could not be confirmed against the wording of the correspondence. Left blank for you to enter.`;
    default:
      return `${label}: not used. Left blank for you to enter.`;
  }
}

/** Which dimensions of the form are still unknown, in length, width, height order. */
export function missingDimensions(form) {
  return Object.entries(DIMENSION_FORM_KEYS)
    .filter(([, key]) => {
      const n = Number(form?.[key]);
      return !(form?.[key] !== '' && form?.[key] != null && Number.isFinite(n) && n > 0);
    })
    .map(([field]) => field);
}
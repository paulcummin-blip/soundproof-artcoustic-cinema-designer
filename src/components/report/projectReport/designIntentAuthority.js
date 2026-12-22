/**
 * designIntentAuthority.js
 * ------------------------
 * WHICH Design Intent the Project Report shows.
 *
 * The report always has a Design Intent: the deterministic paragraph the report's
 * own intent authority composes from the saved design, which is what the report
 * renders when nothing else is accepted. When an Astra narrative has been
 * generated for THIS report and validated, and the evidence it was written
 * against is still the evidence the report stands on, that narrative is shown
 * instead.
 *
 * The order is deliberate and it is the reliability rule: the deterministic text
 * is the floor, never the casualty. A narrative that was refused, that failed, or
 * that was written for a different design is not shown at all — it is not
 * displayed partially, not displayed with a warning, and never mixed with the
 * deterministic text. The report reads as one finished document either way.
 *
 * This is the DISPLAY half of the rule the shared record states for the server:
 * the narrative is shown only when it was accepted in full, its text is finished
 * prose rather than a fragment, and every fingerprint both sides state agrees.
 *
 * Pure: no React, no DOM, no side effects.
 */

import { readCommercialNarrative } from './commercialSectionCatalogue';
import { presentWholeDecibelFigures } from '@/components/report/reportNumberPresentation';

/** The status a narrative must carry to be displayable at all. */
const ACCEPTED = 'accepted';

const FINGERPRINT_KEYS = ['engineeringFingerprint', 'calculationFingerprint', 'seatPriorityFingerprint'];

/** The two sources a report's Design Intent can come from. */
export const DESIGN_INTENT_SOURCE = Object.freeze({
  ASTRA: 'astra',
  DETERMINISTIC: 'deterministic',
});

function asText(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Whether returned text is finished prose rather than a fragment: it ends on
 * sentence punctuation, is long enough to be a paragraph, and carries more than
 * one sentence. Incomplete output is never displayed, whatever its status says.
 */
export function isCompleteDesignIntentText(text) {
  const value = asText(text);
  if (!value) return false;
  if (value.length < 120) return false;
  if (!/[.!?"\u201d]$/.test(value)) return false;
  return value.split(/[.!?]+/).map((part) => part.trim()).filter(Boolean).length >= 2;
}

/** The three fingerprints, in canonical shape, from either side. */
function fingerprintsOf(value) {
  const given = (value && typeof value === 'object') ? value : {};
  return Object.fromEntries(FINGERPRINT_KEYS.map((key) => [key, asText(given[key])]));
}

/**
 * Resolve the Design Intent the report shows.
 *
 * @param {Object} input
 * @param {string|null} [input.deterministic] — the report's own composed intent
 * @param {Object|null} [input.saved] — the saved Astra narrative metadata
 * @param {Object|null} [input.currentSourceFingerprints] — the evidence the saved
 *   report stands on now
 * @param {string|null} [input.currentGeometryFingerprint] — the geometry the design
 *   holds now, from the shared report geometry authority. A narrative whose frozen
 *   geometry has moved explains a seating position the design no longer has, so it is
 *   not shown and the report's deterministic intent stands instead.
 * @param {string|null} [input.currentVisualFingerprint] — the pictures that represent
 *   the design now, from the shared report visual context authority. A narrative whose
 *   frozen image identity has moved was written while a different set of images stood
 *   for this design, so it is not shown and the deterministic intent stands instead.
 * @returns {{ text: string|null, source: string, reason: string|null }}
 */
export function resolveDesignIntent({
  deterministic = null,
  saved = null,
  currentSourceFingerprints = null,
  currentGeometryFingerprint = null,
  currentVisualFingerprint = null,
} = {}) {
  const fallback = asText(deterministic);
  const record = (saved && typeof saved === 'object' && !Array.isArray(saved)) ? saved : null;

  const asDeterministic = (reason) => ({
    text: presentWholeDecibelFigures(fallback),
    source: DESIGN_INTENT_SOURCE.DETERMINISTIC,
    reason,
    // No accepted narrative means no coordinated commercial narrative either: the
    // report prints its own deterministic commentary for every section.
    sections: {},
    // ADI-WRITER-02 (defect E): no accepted record means no per-section state.
    provenance: null,
  });

  if (!record) return asDeterministic('no_saved_narrative');
  if (record.status !== ACCEPTED) return asDeterministic(`not_accepted:${record.status || 'unknown'}`);

  const text = asText(record.text);
  if (!isCompleteDesignIntentText(text)) return asDeterministic('incomplete_narrative');

  // A fingerprint that either side cannot state is never treated as a difference,
  // so a narrative is never hidden for a reason the report cannot state.
  const savedFp = fingerprintsOf(record.evidence_fingerprints);
  const currentFp = fingerprintsOf(currentSourceFingerprints);
  for (const key of FINGERPRINT_KEYS) {
    if (!savedFp[key] || !currentFp[key]) continue;
    if (savedFp[key] !== currentFp[key]) return asDeterministic(`evidence_moved:${key}`);
  }

  // THE GEOMETRY, on the same rule: a fingerprint either side cannot state is never
  // treated as a difference, and a difference is decisive. The narrative may explain
  // where the seating sits, so it is only current while the seating is still there.
  const savedGeometry = asText(record.geometry_fingerprint);
  const currentGeometry = asText(currentGeometryFingerprint);
  if (savedGeometry && currentGeometry && savedGeometry !== currentGeometry) {
    return asDeterministic('geometry_moved');
  }

  // THE PICTURES, on the same rule again. The narrative was written having been shown
  // one set of images, so it is current only while that selection is still the one
  // representing this design. Replacing a render changes the visual identity, and the
  // narrative falls back to the report's own deterministic intent rather than
  // describing a cinema whose pictures have moved on.
  const savedVisual = asText(record.visual_fingerprint);
  const currentVisual = asText(currentVisualFingerprint);
  if (savedVisual && currentVisual && savedVisual !== currentVisual) {
    return asDeterministic('visual_moved');
  }

  // ADI-WRITER-02 (defect A): every predicted output capability figure in this
  // prose is presented in whole decibels, through the report's one numerical
  // presentation authority. Presentation only: the stored narrative is untouched,
  // the full-precision evidence behind it is untouched, and no rounded value is
  // ever read back into a calculation or a grade.
  const presented = (value) => presentWholeDecibelFigures(value);
  const acceptedSections = readCommercialNarrative(record).sections;

  return {
    text: presented(text),
    source: DESIGN_INTENT_SOURCE.ASTRA,
    reason: null,
    // ADI-LANG-02: the SAME accepted record's other commercial sections, read by
    // the same rule as the Design Intent itself. They are displayed only because
    // the record as a whole is displayable: the evidence, geometry and picture
    // fingerprints that decide this are shared by every section, so one read
    // decides the whole narrative and no section can be shown from a record whose
    // evidence has moved.
    sections: Object.fromEntries(Object.entries(acceptedSections)
      .map(([key, value]) => [key, presented(value)])),
    // ADI-WRITER-02 (defect E): what happened to each section when the narrative
    // was accepted — written, corrected, or deliberately left empty. It is the only
    // authority that can tell an intentional omission from a section that was never
    // returned, and it is never inferred from the words on the page.
    provenance: record.section_provenance || null,
  };
}

export default resolveDesignIntent;
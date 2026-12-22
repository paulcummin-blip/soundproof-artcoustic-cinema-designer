/**
 * commercialSectionGuards.js (shared, PROJECT REPORT ONLY)
 * --------------------------------------------------------
 * ADI-LANG-02. The deterministic protections that travel with the report's
 * coordinated commercial narrative.
 *
 * The validator already refuses an ungrounded claim, an invented figure, a level
 * the pack does not state, a product the design does not specify, a scope the
 * evidence does not cover and the house-style wording the writer may never use.
 * This module adds the protections that are specific to the report's own
 * commercial sections and are not expressible as a claim:
 *
 *   - REPORT-08E: the difference between the target and the predicted post-EQ
 *     capability is never described as unused playback headroom, spare output, a
 *     reserve to draw on or a numerical EQ allowance, and sixth-order bandpass
 *     terminology is not introduced. This is a permanent requirement of the
 *     published report, so it is checked on the words that reach the page.
 *   - The stock illustrations the briefs forbid are refused rather than trusted,
 *     because a repeated aircraft or rainstorm is exactly the generic writing the
 *     section exists to replace.
 *
 * A refusal here is a refusal like any other: the draft is not accepted, the
 * previous narrative stands, and nothing partial is written. Wording only — no
 * figure, level, product or result is read, changed or re-derived.
 *
 * Pure: no React, no SDK, no runtime-specific APIs.
 */

import { commercialSurplusViolations } from '../adiWriter/commercialSurplusGuard.js';

/** A phrase that may never appear in a given section, and why. */
const SECTION_PROTECTIONS = Object.freeze({
  subwoofer_system: Object.freeze([
    {
      pattern: /\bheadroom\b/i,
      detail: 'headroom language is never used for the bass capability',
    },
    {
      pattern: /\bspare (?:output|capability|capacity)\b/i,
      detail: 'the capability difference is never described as spare output',
    },
    {
      pattern: /\breserve to draw on\b/i,
      detail: 'the capability difference is never described as a reserve to draw on',
    },
    {
      pattern: /\bEQ (?:allowance|headroom|reserve)\b/i,
      detail: 'the equalisation demand is never presented as a numerical allowance',
    },
    {
      pattern: /\bunused (?:playback )?(?:headroom|output|capacity)\b/i,
      detail: 'unused playback capability is never claimed',
    },
    {
      pattern: /\bsixth[- ]order bandpass\b/i,
      detail: 'sixth-order bandpass terminology is not introduced',
    },
  ]),
  spatial_resolution: Object.freeze([
    {
      pattern: /\b(?:rainstorm|passing (?:aircraft|aeroplane|plane)|helicopter)\b/i,
      detail: 'the stock aircraft or rain illustration is not reused',
    },
  ]),
  dynamic_range: Object.freeze([
    {
      pattern: /\b(?:rainstorm|passing (?:aircraft|aeroplane|plane)|helicopter)\b/i,
      detail: 'the stock aircraft or rain illustration is not reused',
    },
  ]),
  timbre_matching: Object.freeze([
    {
      pattern: /\b(?:sounds?|sound) (?:identical|identically|exactly the same|the same)\b|\bidentical (?:sound|tonal character|timbre)\b|\btonally identical\b/i,
      detail: 'different loudspeakers are never claimed to sound identical',
    },
  ]),
});

/** Every protection that applies to one section, as a list of rules. */
export function commercialSectionProtections(sectionId) {
  return SECTION_PROTECTIONS[sectionId] || [];
}

/**
 * The violations this module contributes for one section's text.
 *
 * @param {Object} input
 * @param {string} input.section — the writer section id
 * @param {string} input.text — the section text as returned
 * @returns {Array<{code: string, section: string, detail: string, rejection: string}>}
 */
export function commercialSectionViolations({ section = null, text = '' } = {}) {
  const id = typeof section === 'string' ? section : '';
  const body = typeof text === 'string' ? text : '';
  if (!id || !body.trim()) return [];
  const violations = [];
  for (const rule of commercialSectionProtections(id)) {
    const match = rule.pattern.exec(body);
    if (!match) continue;
    violations.push({
      code: 'report_commercial_protection',
      rejection: 'report_commercial_protection',
      section: id,
      detail: `${rule.detail}: "${match[0]}"`,
    });
  }
  // ADI-WRITER-02 (defect B): the P14 numerical-surplus protection is applied to
  // EVERY commercial section of both documents, not to the subwoofer section
  // alone, and it reads the meaning — a stated difference, a position above the
  // target, or the target and a higher capability offered together — rather than a
  // list of individual words.
  violations.push(...commercialSurplusViolations({ section: id, text: body }));
  return violations;
}

export default commercialSectionViolations;
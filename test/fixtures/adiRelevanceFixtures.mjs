/**
 * test/fixtures/adiRelevanceFixtures.mjs
 * --------------------------------------
 * ADI-LANGUAGE-01B, focused verification. Disposable, non-persistent designs that
 * change exactly ONE thing at a time, so any difference in the selected editorial
 * guidance can only have come from that one thing.
 *
 *   - one underlying cinema, four recorded customer priorities;
 *   - one underlying cinema, five screen loudspeaker identities;
 *   - one underlying cinema, four different published engineering strengths.
 *
 * Every case is fed through the REAL writer input builders, so the selection
 * measured from it is the selection production performs. No provider is called, no
 * project is read and nothing is written.
 */

import { buildEditorialBrief } from '../../base44/shared/proposalWriter/writerDesignContext.js';
import { ADI_SELECTION_FIXTURES } from './adiSelectionFixtures.mjs';

/** The one underlying cinema: fixture A, deep-copied so no case can alter another. */
export const RELEVANCE_BASE_PACK = JSON.parse(
  JSON.stringify(ADI_SELECTION_FIXTURES.find((fixture) => fixture.id === 'A').pack),
);

/** A design context carrying an approved brief, exactly as the real builder does. */
export function briefContext(text) {
  if (!text) return null;
  return { editorial_brief: buildEditorialBrief({ proposal: { client_brief: text } }) };
}

/**
 * The same cinema, the same room, the same products, the same engineering evidence
 * and the same requested sections. Only the recorded customer priority differs.
 */
export const CUSTOMER_PRIORITIES = Object.freeze([
  {
    key: 'dialogue',
    label: 'Dialogue clarity',
    brief: 'Dialogue clarity is particularly important to us.',
  },
  {
    key: 'discreet',
    label: 'Discreet architectural integration',
    brief: 'Discreet architectural integration is particularly important to us.',
  },
  {
    key: 'impact',
    label: 'Cinematic impact and dynamic performance',
    brief: 'Cinematic impact and dynamic performance are particularly important to us.',
  },
  {
    key: 'none',
    label: 'No recorded priority',
    brief: null,
  },
]);

/** The published level of every parameter, all at one level, with overrides applied. */
const ALL_PARAMETERS = [5, 6, 9, 10, 12, 13, 14, 20];
const LEVEL_RANK = { L4: 4, L3: 3, L2: 2, L1: 1 };

/**
 * The same cinema with different PUBLISHED engineering results. The room, products,
 * seating and screen are untouched: only the graded levels the engineering
 * authority published differ.
 *
 * The strength stories are ordered strongest first, exactly as the real builder
 * ranks them, so the pack stays internally consistent.
 */
export function packWithLevels(overrides = {}) {
  const pack = JSON.parse(JSON.stringify(RELEVANCE_BASE_PACK));
  const levels = Object.fromEntries(
    ALL_PARAMETERS.map((id) => [id, overrides[id] || 'L2']),
  );
  const option = pack.options[0];
  option.facts.parameters = Object.entries(levels).map(([id, level]) => ({
    parameter_id: Number(id),
    key: `P${id}`,
    label: `Parameter ${id}`,
    level,
    value: null,
    text: level,
    kind: 'report_parameter',
  }));
  option.strength_stories = Object.entries(levels)
    .sort((a, b) => LEVEL_RANK[b[1]] - LEVEL_RANK[a[1]])
    .map(([id, level], index) => ({
      story_id: `story-p${id}`,
      rank: index + 1,
      title: `Parameter ${id}`,
      level,
      evidence_parameter_ids: [Number(id)],
      allowed_claim_ids: [],
    }));
  return pack;
}

/** The same cinema with one different screen loudspeaker identity. */
export function packWithScreenModel(model) {
  const pack = JSON.parse(JSON.stringify(RELEVANCE_BASE_PACK));
  pack.options[0].facts.system.products.find((row) => row.area === 'LCR').value = model;
  return pack;
}

/** The four published-strength scenarios. */
export const EVIDENCE_CASES = Object.freeze([
  { key: 'bass', label: 'Exceptional bass consistency', levels: { 20: 'L4' } },
  { key: 'dynamic', label: 'Strong dynamic range', levels: { 12: 'L3', 13: 'L3' } },
  { key: 'spatial', label: 'Strong spatial performance', levels: { 5: 'L3', 6: 'L3', 9: 'L3', 10: 'L3' } },
  { key: 'modest', label: 'Modest performance without exceptional results', levels: {} },
]);

/** The product identities exercised by the product-relevance suite. */
export const PRODUCT_CASES = Object.freeze([
  // The seven manufacturer-confirmed array models, in the owner's own spelling
  // and in the catalogue's registry spelling.
  { model: 'EVOLVE 4-2', array: true },
  { model: 'EVOLVE 6-3', array: true },
  { model: 'EVOLVE 8-4', array: true },
  { model: 'Spitfire Q 4-3', array: true },
  { model: 'Spitfire Q 6-3', array: true },
  { model: 'Spitfire Q 4-5', array: true },
  { model: 'Spitfire Q 8-5', array: true },
  { model: 'Spitfire Q4-3', array: true },
  { model: 'Spitfire Q6-3', array: true },
  { model: 'Evolve 4-2', array: true },
  { model: 'evolve-8-4', array: true },
  // Everything else in the current catalogue is non-array.
  { model: 'EVOLVE 2-1', array: false },
  { model: 'EVOLVE 3-1', array: false },
  { model: 'EVOLVE 1-1', array: false },
  { model: 'EVOLVE 1', array: false },
  { model: 'Architect 2-1', array: false },
  { model: 'Architect 4-2 MkII', array: false },
  { model: 'Architect PAS2-2', array: false },
  { model: 'SUB4-12', array: false },
  { model: 'Mikro', array: false },
  { model: 'Spitfire Cloud', array: false },
  // Unresolved or unconfirmed names are never an array.
  { model: 'Spitfire Q6', array: false },
  { model: 'Spitfire Q 9-9', array: false },
  { model: 'EVOLVE 9-9', array: false },
]);

export default {
  CUSTOMER_PRIORITIES,
  EVIDENCE_CASES,
  PRODUCT_CASES,
  RELEVANCE_BASE_PACK,
  briefContext,
  packWithLevels,
  packWithScreenModel,
};
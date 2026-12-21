/**
 * test/adi-lang01b-product-and-evidence-relevance.test.mjs
 * --------------------------------------------------------
 * ADI-LANGUAGE-01B, focused verification 2 and 3.
 *
 * PRODUCT RELEVANCE. One cinema, one different screen loudspeaker identity at a
 * time. Array guidance may only follow a confirmed array model, the classification
 * must come from the owner-supplied list and nothing else, and a non-array model
 * must receive equally positive commercial treatment.
 *
 * EVIDENCE RELEVANCE. One cinema, one different set of PUBLISHED engineering
 * results at a time. Each stated strength must be able to change the specialist
 * guidance, and modest evidence must never attract an exceptional-result lesson.
 *
 * Nothing here grades, recalculates or alters a published result: the fixtures
 * state the levels the engineering authority published, and the suite reads them.
 *
 * Fixtures only: no proposal is generated, no provider is called, nothing is
 * written.
 *
 * Run: node --test test/adi-lang01b-product-and-evidence-relevance.test.mjs
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  ADI_ARRAY_MODEL_KEYS,
  ADI_ARRAY_MODELS,
  ADI_LANGUAGE_LESSONS,
  ADI_LANGUAGE_PERMANENT_PRINCIPLES,
  buildAdiLanguageBlock,
} from '../base44/shared/adiLanguage/index.js';
import { buildWriterInput } from '../base44/shared/proposalWriter/writerInputBuilder.js';
import { buildDesignIntentWriterInput } from '../base44/shared/reportDesignIntent/buildDesignIntentWriterInput.js';
import {
  EVIDENCE_CASES,
  PRODUCT_CASES,
  packWithLevels,
  packWithScreenModel,
} from './fixtures/adiRelevanceFixtures.mjs';

const proposalFor = (pack) => buildAdiLanguageBlock({ input: buildWriterInput({ pack }) });
const designIntentFor = (pack) => buildAdiLanguageBlock({ input: buildDesignIntentWriterInput({ pack }) });

describe('ADI-LANGUAGE-01B: product relevance', () => {
  it('classifies arrays only from the manufacturer-confirmed seven', () => {
    assert.deepEqual([...ADI_ARRAY_MODEL_KEYS], [
      'q4-3', 'q6-3', 'q4-5', 'q8-5',
      'evolve-4-2', 'evolve-6-3', 'evolve-8-4',
    ]);
    assert.deepEqual([...ADI_ARRAY_MODELS], [
      'Q4-3', 'Q6-3', 'Q4-5', 'Q8-5', 'Evolve 4-2', 'Evolve 6-3', 'Evolve 8-4',
    ]);
    assert.ok(Object.isFrozen(ADI_ARRAY_MODEL_KEYS), 'the approved list cannot be extended at runtime');
    assert.ok(Object.isFrozen(ADI_ARRAY_MODELS), 'the approved list cannot be extended at runtime');
  });

  it('classifies every current model correctly, and resolves catalogue spacing', () => {
    for (const entry of PRODUCT_CASES) {
      const { relevance } = proposalFor(packWithScreenModel(entry.model));
      assert.equal(
        relevance.signals.array_model_specified,
        entry.array,
        `${entry.model} array classification`,
      );
    }
  });

  it('never treats a mixed system as wholly array', () => {
    const { relevance } = proposalFor(packWithScreenModel('EVOLVE 4-2'));
    assert.ok(relevance.stated.models.length > 1, 'the base cinema specifies more than one model');
    assert.deepEqual(relevance.stated.array_models, ['EVOLVE 4-2']);
    assert.ok(
      !relevance.stated.array_models.includes('EVOLVE 2-1'),
      'a non-array loudspeaker in the same system is never recorded as an array',
    );
  });

  it('states the array fact only for a confirmed array model', () => {
    for (const entry of PRODUCT_CASES) {
      const { relevance } = proposalFor(packWithScreenModel(entry.model));
      assert.equal(
        relevance.signals.array_model_specified,
        entry.array,
        `${entry.model} array classification`,
      );
      assert.deepEqual(relevance.stated.array_models, entry.array ? [entry.model.toUpperCase()] : []);
    }
  });

  it('promotes the product-knowledge subject for a confirmed array, without a claim', () => {
    const plain = proposalFor(packWithScreenModel('EVOLVE 3-1')).selection;
    const array = proposalFor(packWithScreenModel('Spitfire Q 6-3')).selection;
    assert.ok(plain.subject_ids.includes('12'), 'the non-array design receives product knowledge');
    assert.ok(array.subject_ids.includes('12'), 'the array design receives product knowledge');
    assert.ok(
      array.subject_ids.indexOf('12') < plain.subject_ids.indexOf('12'),
      'the array design receives it earlier in the block',
    );
  });

  it('gives both specifications identical, equally positive commercial guidance', () => {
    const plain = proposalFor(packWithScreenModel('EVOLVE 3-1'));
    const array = proposalFor(packWithScreenModel('Spitfire Q 6-3'));
    assert.deepEqual(plain.selection.lesson_ids, array.selection.lesson_ids);
    assert.ok(plain.block.includes(ADI_LANGUAGE_PERMANENT_PRINCIPLES));
    assert.ok(array.block.includes(ADI_LANGUAGE_PERMANENT_PRINCIPLES));
    assert.equal(plain.block.length > 0 && array.block.length > 0, true);
  });

  it('lets no lesson require an array, so no array claim can be manufactured', () => {
    for (const lesson of ADI_LANGUAGE_LESSONS) {
      for (const gate of ['requires', 'excludes']) {
        const list = Array.isArray(lesson[gate]) ? lesson[gate] : [];
        assert.equal(
          list.includes('array_model_specified'),
          false,
          `${lesson.id} does not gate on array classification`,
        );
      }
    }
  });
});

describe('ADI-LANGUAGE-01B: evidence relevance', () => {
  it('produces four different selections from four different published results', () => {
    const signatures = new Set(EVIDENCE_CASES.map((entry) => {
      const { selection } = proposalFor(packWithLevels(entry.levels));
      return [...selection.subject_ids, '/', ...selection.lesson_ids].join(',');
    }));
    assert.equal(signatures.size, EVIDENCE_CASES.length);
  });

  it('answers exceptional bass consistency with the exceptional-results lesson', () => {
    const bass = proposalFor(packWithLevels({ 20: 'L4' }));
    const modest = proposalFor(packWithLevels({}));
    assert.equal(bass.relevance.signals.exceptional_bass_consistency, true);
    assert.ok(bass.selection.lesson_ids.includes('ADI-LANG-012'));
    assert.ok(!modest.selection.lesson_ids.includes('ADI-LANG-012'));
    assert.equal(bass.relevance.signals.modest_evidence, false);
  });

  it('answers a strong dynamic range with the output guidance', () => {
    const dynamic = proposalFor(packWithLevels({ 12: 'L3', 13: 'L3' }));
    const modest = proposalFor(packWithLevels({}));
    assert.equal(dynamic.relevance.signals.strong_dynamic_range, true);
    assert.equal(dynamic.relevance.signals.output_demand, true);
    assert.ok(dynamic.selection.lesson_ids.includes('ADI-LANG-028'));
    assert.ok(!modest.selection.lesson_ids.includes('ADI-LANG-028'));

    const dynamicIntent = designIntentFor(packWithLevels({ 12: 'L3', 13: 'L3' }));
    assert.ok(dynamicIntent.selection.lesson_ids.includes('ADI-LANG-003'));
  });

  it('answers strong spatial performance with the spatial guidance', () => {
    const spatial = proposalFor(packWithLevels({ 5: 'L3', 6: 'L3', 9: 'L3', 10: 'L3' }));
    const modest = proposalFor(packWithLevels({}));
    assert.equal(spatial.relevance.signals.strong_spatial_resolution, true);
    assert.ok(spatial.selection.lesson_ids.includes('ADI-LANG-015'));
    assert.ok(!modest.selection.lesson_ids.includes('ADI-LANG-015'));
  });

  it('never awards an exceptional lesson to modest evidence', () => {
    const modest = proposalFor(packWithLevels({}));
    assert.equal(modest.relevance.signals.modest_evidence, true);
    assert.equal(modest.relevance.signals.notable_strength, false);
    for (const lesson of ['ADI-LANG-012', 'ADI-LANG-015', 'ADI-LANG-028']) {
      assert.ok(!modest.selection.lesson_ids.includes(lesson), `${lesson} is not awarded`);
    }
    assert.ok(modest.selection.lesson_ids.length > 0, 'modest evidence still receives guidance');
  });

  it('reads the published levels without adding a grade of its own', () => {
    for (const entry of EVIDENCE_CASES) {
      const { relevance } = proposalFor(packWithLevels(entry.levels));
      for (const [signal, value] of Object.entries(relevance.signals)) {
        assert.equal(typeof value, 'boolean', `${signal} is a statement, not a computed figure`);
      }
      assert.equal('score' in relevance, false, 'no score is produced');
      assert.equal('rating' in relevance, false, 'no rating is produced');
    }
  });
});
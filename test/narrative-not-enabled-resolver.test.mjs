/**
 * narrative-not-enabled-resolver.test.mjs
 * ----------------------------------------
 * Focused tests for the release blocker: the stored `narrative_not_enabled`
 * marker must be restricted to PASSIVE reopen, so a previously issued
 * writer-disabled report cannot mask a genuine provider, validation or
 * readback failure on a new explicitly requested generation.
 *
 *   node --test test/narrative-not-enabled-resolver.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveNarrativeNotEnabled } from '../src/components/report/projectReport/narrativeNotEnabledResolver.js';

const markedSnapshot = { payload: { narrative_not_enabled: true } };
const plainSnapshot = { payload: {} };

test('passive reopen of a previously issued writer-disabled report is optional', () => {
  assert.equal(resolveNarrativeNotEnabled({
    autoIntentStatus: 'idle',
    autoIntentReason: null,
    savedSnapshot: markedSnapshot,
    savedNarrativeAccepted: false,
    regenerateIntent: false,
  }), true);
});

test('a fresh writer_flag_off refusal is optional regardless of the marker', () => {
  assert.equal(resolveNarrativeNotEnabled({
    autoIntentStatus: 'failed',
    autoIntentReason: 'writer_flag_off',
    savedSnapshot: plainSnapshot,
    savedNarrativeAccepted: false,
    regenerateIntent: true,
  }), true);
});

test('a new provider failure on a previously marked snapshot is retained, not masked', () => {
  assert.equal(resolveNarrativeNotEnabled({
    autoIntentStatus: 'failed',
    autoIntentReason: 'provider_failed',
    savedSnapshot: markedSnapshot,
    savedNarrativeAccepted: false,
    regenerateIntent: true,
  }), false);
});

test('a new validation failure on a previously marked snapshot is retained', () => {
  assert.equal(resolveNarrativeNotEnabled({
    autoIntentStatus: 'failed',
    autoIntentReason: 'validation_failed',
    savedSnapshot: markedSnapshot,
    savedNarrativeAccepted: false,
    regenerateIntent: true,
  }), false);
});

test('a new readback failure on a previously marked snapshot is retained', () => {
  assert.equal(resolveNarrativeNotEnabled({
    autoIntentStatus: 'failed',
    autoIntentReason: 'readback_failed',
    savedSnapshot: markedSnapshot,
    savedNarrativeAccepted: false,
    regenerateIntent: true,
  }), false);
});

test('an updateReport run with a marked prior snapshot and a genuine writer failure is retained', () => {
  assert.equal(resolveNarrativeNotEnabled({
    autoIntentStatus: 'failed',
    autoIntentReason: 'provider_failed',
    savedSnapshot: markedSnapshot,
    savedNarrativeAccepted: false,
    updateReport: true,
  }), false);
});

test('an autoStore run with a marked prior snapshot and a genuine writer failure is retained', () => {
  assert.equal(resolveNarrativeNotEnabled({
    autoIntentStatus: 'failed',
    autoIntentReason: 'validation_failed',
    savedSnapshot: markedSnapshot,
    savedNarrativeAccepted: false,
    autoStore: true,
  }), false);
});

test('an updateReport run with a marked prior snapshot and a live writer_flag_off refusal is optional', () => {
  assert.equal(resolveNarrativeNotEnabled({
    autoIntentStatus: 'failed',
    autoIntentReason: 'writer_flag_off',
    savedSnapshot: markedSnapshot,
    savedNarrativeAccepted: false,
    updateReport: true,
  }), true);
});

test('an autoStore run with a marked prior snapshot and a live writer_flag_off refusal is optional', () => {
  assert.equal(resolveNarrativeNotEnabled({
    autoIntentStatus: 'failed',
    autoIntentReason: 'writer_flag_off',
    savedSnapshot: markedSnapshot,
    savedNarrativeAccepted: false,
    autoStore: true,
  }), true);
});

test('passive reopen does not mask a completed new narrative', () => {
  assert.equal(resolveNarrativeNotEnabled({
    autoIntentStatus: 'complete',
    autoIntentReason: null,
    savedSnapshot: markedSnapshot,
    savedNarrativeAccepted: false,
    regenerateIntent: false,
  }), false);
});

test('passive reopen with an already accepted saved narrative is not optional', () => {
  assert.equal(resolveNarrativeNotEnabled({
    autoIntentStatus: 'idle',
    autoIntentReason: null,
    savedSnapshot: markedSnapshot,
    savedNarrativeAccepted: true,
    regenerateIntent: false,
  }), false);
});
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writerUnavailabilityIsExpected as expected } from '../base44/shared/reportDesignIntent/writerAvailability.js';
import { resolveGptWriterFlag } from '../base44/shared/proposalWriter/proposalWriterFlag.js';
import { designSummaryFailureWarrantsAlert as warrants } from '../src/components/report/projectReport/autoDesignIntentGate.js';
import { resolveNarrativeNotEnabled } from '../src/components/report/projectReport/narrativeNotEnabledResolver.js';

const REFUSED = { ok: false, reason: 'writer_flag_off' };
const FLAG_OFF_REASON = 'writer_flag_off: The Astra writer is not enabled for this login. No evidence was read and no provider call was made.';
const scoped = { enabled: true, accounts: ['acctA'], emails: [] };

test('writer intentionally unavailable: switched off for everyone → expected, no incident', () => {
  const flag = resolveGptWriterFlag({ config: { enabled: false }, accountId: 'acctB' });
  assert.equal(expected({ attempt: REFUSED, flag, writerAccountId: 'acctB' }), true);
});

test('writer intentionally unavailable: scoped flag, login account not listed → expected', () => {
  const flag = resolveGptWriterFlag({ config: scoped, accountId: 'acctB' });
  assert.equal(flag.enabled, false);
  assert.equal(expected({ attempt: REFUSED, flag, writerAccountId: 'acctB' }), true);
});

test('writer unavailable only because the login account could not be resolved → genuine access failure', () => {
  const flag = resolveGptWriterFlag({ config: scoped, accountId: null });
  assert.equal(expected({ attempt: REFUSED, flag, writerAccountId: null }), false);
  assert.equal(expected({ attempt: REFUSED, flag, writerAccountId: '  ' }), false);
});

test('authorised login is enabled by the existing permissions and is never an unavailable state', () => {
  const flag = resolveGptWriterFlag({ config: scoped, accountId: 'acctA' });
  assert.equal(flag.enabled, true);
  assert.equal(expected({ attempt: REFUSED, flag, writerAccountId: 'acctA' }), false);
});

test('every other refusal stays a genuine failure', () => {
  const flag = resolveGptWriterFlag({ config: scoped, accountId: 'acctA' });
  for (const reason of ['provider_failed', 'validation_failed', 'accepted_text_missing', 'report_evidence_unavailable']) {
    assert.equal(expected({ attempt: { ok: false, reason }, flag, writerAccountId: 'acctA' }), false);
  }
});

test('client: writer-not-enabled never alerts, whether or not the report is ready', () => {
  assert.equal(warrants({ reportReady: true, reason: FLAG_OFF_REASON }), false);
  assert.equal(warrants({ reportReady: false, reason: FLAG_OFF_REASON }), false);
});

test('client: genuine failures still alert (ready report; other refusal; no stated reason)', () => {
  assert.equal(warrants({ reportReady: true, reason: 'provider_failed: timeout' }), true);
  assert.equal(warrants({ reportReady: true, reason: 'validation_failed: x' }), true);
  assert.equal(warrants({ reportReady: true, reason: 'The saved report could not be loaded. Retry to read it again.' }), true);
  assert.equal(warrants({ reportReady: true }), true);
  assert.equal(warrants({}), true);
});

test('client: incomplete design never alerts', () => {
  assert.equal(warrants({ reportReady: false, reason: 'The saved report could not be loaded. Retry to read it again.' }), false);
});

test('optional writer does not block the report: writer_flag_off resolves to the optional state', () => {
  assert.equal(resolveNarrativeNotEnabled({ autoIntentStatus: 'failed', autoIntentReason: FLAG_OFF_REASON }), true);
  assert.equal(resolveNarrativeNotEnabled({ autoIntentStatus: 'failed', autoIntentReason: 'provider_failed: x' }), false);
});
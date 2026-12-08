import { test } from 'node:test'; import assert from 'node:assert/strict';
import { isNarrativeNotEnabledReason as f } from '/app/src/components/report/projectReport/optionalNarrativeAuthority.js';
import { resolveGptWriterFlag as r } from '/app/base44/shared/proposalWriter/proposalWriterFlag.js';
test('reasons', () => {
  assert.equal(f('writer_flag_off: The Astra writer is not enabled for this login. No evidence was read and no provider call was made.'), true);
  for (const x of ['provider_failed: x','validation_failed: x','accepted_text_missing','report_evidence_unavailable: x','The saved report is missing a completed project summary.','Your design answers could not be verified.',null,'']) assert.equal(f(x), false);
});
test('flag scope', () => {
  const config = { enabled: true, accounts: ['6a2690efdfb8492ee7facc01','6a82f6d2eab0f206c223f012'], emails: [] };
  assert.equal(r({ config, accountId: '6a82f6d2eab0f206c223f012' }).enabled, true);
  assert.equal(r({ config, accountId: '6a2690efdfb8492ee7facc01' }).enabled, true);
  assert.equal(r({ config, accountId: 'someDealer' }).enabled, false);
  assert.equal(r({ config, accountId: 'someDealer', isMasterAdmin: true }).enabled, false);
  assert.equal(r({ config: { ...config, accounts: [...config.accounts, 'someDealer'] }, accountId: 'someDealer' }).enabled, true);
});

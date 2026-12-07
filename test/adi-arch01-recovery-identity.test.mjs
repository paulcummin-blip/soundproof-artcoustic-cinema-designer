// ADI-ARCH-01: interrupted engineering publication recovery verifies the intended
// publication identity (both provenance stamps + report snapshot), not the key.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { establishOutcome } from '../base44/shared/pendingOutcome.mjs';
import { publicationIntent, verifyCompatibilityReadback } from '../base44/shared/engineeringPublicationCompatibility.js';

const FP = 'eng-fp-1';
const REV = '2026-12-07T10:00:00.000Z';
const pub = (inputs, facts, price) => ({
  engineering_fingerprint: FP,
  provenance: inputs ? { engineering_inputs_fingerprint: inputs, report_facts_fingerprint: facts } : undefined,
  report_snapshot: { priceData: { total: price }, placedSpeakers: [{ id: 'a' }] },
});
const OLD = pub('in-1', 'facts-1', 100);
const NEW = pub('in-1', 'facts-2', 120);
const UNSTAMPED = pub(null, null, 100);

const readers = (storedPublication, pointer = FP) => ({
  readVersion: async () => ({ id: 'v1', published_fingerprint: pointer, updated_date: REV }),
  readProject: async () => ({}),
  readCache: async () => ({ engineering_publications: storedPublication ? { [FP]: storedPublication } : {} }),
  readEngineeringRecords: async () => [],
});
const pending = (intended) => {
  const intent = publicationIntent(intended);
  return { id: 'save-1', plan: { writes: [{
    entity: 'EngineeringPublication', projectId: 'p1', versionId: 'v1', accountId: 'a1',
    fingerprint: FP, revision: REV, ...(intent ? { intent } : {}),
  }] } };
};

test('R1. interrupted update with only the OLD publication present does not settle as landed', async () => {
  assert.equal(await establishOutcome(pending(NEW), readers(OLD)), 'uncertain');
  // key-only is exactly what used to (wrongly) pass:
  assert.equal(await establishOutcome(pending(NEW), readers(UNSTAMPED)), 'uncertain');
});

test('R2. interrupted update with the intended publication durably stored settles landed', async () => {
  assert.equal(await establishOutcome(pending(NEW), readers(structuredClone(NEW))), 'landed');
  // identical criteria as direct write confirmation
  assert.equal(verifyCompatibilityReadback(NEW, structuredClone(NEW)), true);
  assert.equal(verifyCompatibilityReadback(NEW, OLD), false);
  // report snapshot alone differing is not landed either
  const stampsOnly = { ...NEW, report_snapshot: OLD.report_snapshot };
  assert.equal(await establishOutcome(pending(NEW), readers(stampsOnly)), 'uncertain');
});

test('R3. older unstamped plan keeps key-only recovery, and never confirms a newer stamped update', async () => {
  // legacy plan (no intent): original safe behaviour preserved
  assert.equal(await establishOutcome(pending(UNSTAMPED), readers(UNSTAMPED)), 'landed');
  assert.equal(await establishOutcome(pending(UNSTAMPED), readers(null, null)), 'uncertain');
  // a newer stamped update is not confirmed by an unstamped stored publication
  assert.equal(await establishOutcome(pending(NEW), readers(UNSTAMPED)), 'uncertain');
});
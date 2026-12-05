import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { recordSaveSamples, readSaveSummary, summarizeSaveSamples } from '../base44/shared/systemHealth/saveReliability.js';

const id = n => n.toString(16).padStart(24, '0');
const example = { operation_id: randomUUID(), project_id: id(1), version_id: id(2),
  frontend_build_id: randomUUID(), source: 'manual', outcome: 'recovered', elapsed_ms: 105,
  retry_count: 0, reconciliation_count: 1, account_id: 'untrusted', design_state: { private: true } };

test('batched ingestion verifies scope once and stores only bounded diagnostic evidence', async () => {
  const rows = [];
  const entity = {
    filter: async () => rows,
    bulkCreate: async records => rows.push(...records),
  };
  let checks = 0;
  const authorize = async (p, v) => {
    checks++;
    return p === id(1) && v === id(2) ? id(3) : null;
  };
  assert.equal(await recordSaveSamples(entity, [example, example,
    { ...example, operation_id: randomUUID(), version_id: id(4) },
    { ...example, operation_id: randomUUID(), elapsed_ms: -1 }], authorize, 10000), 1);
  assert.equal(checks, 2);
  assert.equal(rows[0].account_id, id(3));
  assert.equal(rows[0].data_committed, true);
  assert.equal(rows[0].frontend_build_id, example.frontend_build_id);
  assert.equal(rows[0].design_state, undefined);
  assert.equal(await recordSaveSamples(entity, [example], authorize), 0);
});

test('all terminal categories share one denominator and small samples suppress p95', () => {
  const records = Array.from({ length: 20 }, (_, i) => ({
    operation_id: id(i), save_outcome: i === 0 ? 'unresolved' : 'confirmed', elapsed_ms: (i + 1) * 100,
  }));
  const summary = summarizeSaveSamples([...records, records[0]]);
  assert.equal(summary.total, 20);
  assert.equal(summary.counts.confirmed, 19);
  assert.equal(summary.counts.unresolved, 1);
  assert.equal(summary.median, 1050);
  assert.equal(summary.p95, 1900);
  assert.equal(summarizeSaveSamples(records.slice(1)).p95, null);
  assert.equal(summarizeSaveSamples([]).median, null);
});

test('summary scans terminal measurements using a bounded production window', async () => {
  const row = { id: id(1), operation_id: randomUUID(), save_outcome: 'cancelled', elapsed_ms: 12 };
  const entity = { filter: async query => {
    assert.equal(query.runtime_environment, 'production');
    assert.equal(query.operation_type, 'design_save');
    assert.deepEqual(query.last_progress_at, { $gte: 'start', $lt: 'end' });
    return query.id ? [] : [row];
  } };
  assert.equal((await readSaveSummary(entity, 'start', 'end')).counts.cancelled, 1);
});

test('a rejected telemetry delivery does not change or block the save result', async () => {
  const fs = await import('node:fs/promises');
  let source = await fs.readFile(new URL('../src/components/systemHealth/saveReliabilityMonitor.js', import.meta.url), 'utf8');
  source = source.replace(/import .*base44Client.*\n/, 'const base44 = { functions: { invoke: async () => { throw new Error("offline"); } } };\n')
    .replace(/import .*clientExperienceMonitor.*\n/, 'const frontendBuildId = null; const reportClientFailure = () => {}; const shouldDeferMonitoring = () => false;\n')
    .replace("'../../lib/rateLimitCoordination.js'", JSON.stringify(new URL('../src/lib/rateLimitCoordination.js', import.meta.url).href))
    .replace("'@/components/state/saveReliabilityEvidence'", JSON.stringify(new URL('../src/components/state/saveReliabilityEvidence.js', import.meta.url).href))
    .replace('setTimeout(flush, pending.length >= LIMIT ? 0 : 15000)', 'setTimeout(flush, 0)')
    .replace('location.hostname', '"localhost"');
  const { beginSaveMeasurement } = await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"));
  const baseline = {};
  const finish = beginSaveMeasurement(id(1), id(2), 'manual', baseline);
  const { observeSaveEvidence } = await import('../src/components/state/saveReliabilityEvidence.js');
  observeSaveEvidence(baseline, 'dispatched');
  observeSaveEvidence(baseline, 'acknowledged');
  assert.doesNotThrow(() => finish(true));
  await new Promise(resolve => setTimeout(resolve, 10));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  createExportDiagnostics, MAX_CHECKPOINT_SENDS, browserFamily, diag, beginExportDiagnostics, activeExportDiagnostics,
} from '../src/components/library/exportDiagnostics.js';
import {
  sanitizeExportDiagnostics, diagnosticsOrder, isStaleDiagnostics, effectiveDiagnostics,
  writeExportDiagnostics, EXPORT_DIAGNOSTICS_MAX_BYTES,
} from '../base44/shared/systemHealth/exportDiagnostics.js';
import { reportOperationProgress, completeOperation } from '../base44/shared/systemHealth/operationMonitor.js';

const noObserver = () => null;
function recorder(extra = {}) {
  let t = 1000;
  const clock = { now: () => t, advance: (ms) => { t += ms; } };
  const sent = [];
  const rec = createExportDiagnostics({
    now: clock.now, epoch: () => 1_800_000_000_000, observer: noObserver,
    visibility: { isVisible: () => true, subscribe: () => () => {} },
    yieldFn: async () => {}, ua: 'Mozilla/5.0 Chrome/131.0 Safari/537.36',
    send: (snapshot, name) => { sent.push({ snapshot, name }); }, ...extra,
  });
  return { rec, clock, sent };
}

/* ── browser recorder ─────────────────────────────────────────────────────── */

test('elapsed time is recorded per stage, with the last started and last completed stage', () => {
  const { rec, clock } = recorder();
  const a = rec.begin('frame_create'); clock.advance(40); rec.end(a);
  const b = rec.begin('pagination'); clock.advance(900); rec.end(b);
  const s = rec.snapshot();
  assert.equal(s.st.frame_create.ms, 40);
  assert.equal(s.st.pagination.ms, 900);
  assert.equal(s.last_started.n, 'pagination');
  assert.equal(s.last_done.n, 'pagination');
  assert.deepEqual(s.open, []);
  assert.equal(s.env.b, 'Chrome 131');
  rec.finish('completed');
});

test('an unfinished stage is reported as open with its running time', () => {
  const { rec, clock } = recorder();
  rec.begin('raster_first'); clock.advance(7000);
  const s = rec.snapshot();
  assert.deepEqual(s.open, ['raster_first']);
  assert.equal(s.st.raster_first.run, 7000);
  assert.equal(s.last_started.n, 'raster_first');
  assert.equal(s.last_done, null);
  rec.finish('failed');
});

test('a checkpoint sends the summary BEFORE the stage work, and checkpoints are bounded', async () => {
  const { rec, sent } = recorder();
  const token = await rec.checkpoint('pagination');
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].snapshot.open, ['pagination']);
  rec.end(token);
  for (let i = 0; i < 40; i += 1) await rec.checkpoint(`stage_${i}`);
  assert.equal(sent.length, MAX_CHECKPOINT_SENDS);
  rec.finish('completed');
});

test('the Speaker Design companion is summarised by coarse stages only', () => {
  const { rec, clock } = recorder();
  assert.equal(rec.begin('fonts', 'companion'), null);
  const t = rec.begin('raster_all', 'companion'); clock.advance(10); rec.end(t);
  const s = rec.snapshot();
  assert.ok(s.st['sd.raster_all']);
  assert.equal(s.st.raster_all, undefined);
  rec.finish('completed');
});

test('long tasks are kept apart from elapsed time: only overlapping stages are "blocked"', () => {
  let handler = null;
  const { rec, clock } = recorder({
    observer: (onEntries) => { handler = onEntries; return { takeRecords: () => [], disconnect() {} }; },
  });
  const wait = rec.begin('upload'); clock.advance(5000); rec.end(wait);
  const busy = rec.begin('pagination'); clock.advance(3000); rec.end(busy);
  handler([{ startTime: 6000, duration: 2500 }]);
  const s = rec.snapshot();
  assert.equal(s.st.upload.ms, 5000);
  assert.equal(s.st.upload.blk, 0);
  assert.ok(s.st.pagination.blk > 0 && s.st.pagination.blk <= 2500);
  assert.equal(s.lt.ok, true);
  assert.equal(s.lt.n, 1);
  assert.ok(s.lt.longest.st.includes('pagination'));
  rec.finish('completed');
});

test('an unsupported long-task API is reported as unsupported, not as zero blocking', () => {
  const { rec } = recorder();
  assert.equal(rec.snapshot().lt.ok, false);
  rec.finish('completed');
});

test('finish is idempotent and the recorder is inert afterwards', () => {
  const { rec, sent } = recorder();
  const first = rec.finish('completed');
  assert.equal(first.terminal, 'completed');
  assert.equal(rec.finish('failed').terminal, 'completed');
  assert.equal(rec.begin('x'), null);
  assert.equal(rec.attach(), null);
  rec.progress('late');
  assert.equal(sent.length, 0);
});

test('a throwing or rejecting transport never fails the recorder', async () => {
  const { rec } = recorder({ send: () => { throw new Error('network'); } });
  await assert.doesNotReject(() => rec.checkpoint('pagination'));
  const { rec: rec2 } = recorder({ send: () => Promise.reject(new Error('offline')) });
  await assert.doesNotReject(() => rec2.checkpoint('pagination'));
  rec.finish('failed'); rec2.finish('failed');
});

test('the facade is a no-op with no active export and passes work and errors through unchanged', async () => {
  assert.equal(activeExportDiagnostics(), null);
  assert.equal(await diag.span('x', async () => 42), 42);
  assert.equal(diag.spanSync('x', () => 7), 7);
  await assert.rejects(() => diag.span('x', async () => { throw new Error('boom'); }), /boom/);
  assert.throws(() => diag.spanSync('x', () => { throw new Error('sync boom'); }), /sync boom/);
  assert.equal(await diag.checkpoint('x'), null);
});

test('the facade records spans for the active export and starting a new export supersedes the old one', async () => {
  const first = beginExportDiagnostics({ observer: noObserver, send: null });
  await diag.span('registration', async () => 1);
  assert.ok(first.snapshot().st.registration);
  const second = beginExportDiagnostics({ observer: noObserver, send: null });
  assert.equal(first.isFinished(), true);
  assert.equal(activeExportDiagnostics(), second);
  second.finish('completed');
  assert.equal(activeExportDiagnostics(), null);
});

test('the summary holds only fixed names, counts and durations: no content, file names or URLs', () => {
  const { rec, clock } = recorder();
  const t = rec.begin('pagination'); clock.advance(5); rec.end(t);
  rec.note('pages', 12); rec.pageDone(3, 800);
  const text = JSON.stringify(rec.finish('completed'));
  assert.ok(!/https?:|\.pdf|data:|blob:/i.test(text));
  assert.ok(text.length < EXPORT_DIAGNOSTICS_MAX_BYTES);
});

test('browser family is reduced to name and major version', () => {
  assert.equal(browserFamily('Mozilla/5.0 (Macintosh) Version/17.2 Safari/605.1.15'), 'Safari 17');
  assert.equal(browserFamily('Mozilla/5.0 Firefox/130.0'), 'Firefox 130');
  assert.equal(browserFamily('Mozilla/5.0 Chrome/131.0.0.0 Safari/537.36 Edg/131.0'), 'Edge 131');
});

/* ── server side ──────────────────────────────────────────────────────────── */

function wireSummary(overrides = {}) {
  const { rec, clock } = recorder();
  const t = rec.begin('pagination'); clock.advance(1200); rec.end(t);
  const snap = { ...rec.snapshot(), ...overrides };
  rec.finish('completed');
  return JSON.parse(JSON.stringify(snap));
}

test('the sanitiser keeps a genuine summary and drops everything not on the whitelist', () => {
  const raw = wireSummary({ secret: 'x', file_name: 'Client Smith.pdf', url: 'https://signed.example/x' });
  raw.st.pagination.evil = '<script>';
  const clean = sanitizeExportDiagnostics(raw);
  assert.equal(clean.st.pagination.ms, 1200);
  const text = JSON.stringify(clean);
  assert.ok(!/secret|file_name|signed|script|Smith/.test(text));
});

test('the sanitiser rejects unknown versions and missing identity', () => {
  assert.equal(sanitizeExportDiagnostics(null), null);
  assert.equal(sanitizeExportDiagnostics({ ...wireSummary(), v: 2 }), null);
  assert.equal(sanitizeExportDiagnostics({ ...wireSummary(), run: '' }), null);
  assert.equal(sanitizeExportDiagnostics('text'), null);
});

test('numbers are clamped and identifiers are stripped of unsafe characters', () => {
  const raw = wireSummary({ wait_ms: -50, pages: 1e12 });
  raw.st['bad key<>'] = { n: 1, ms: 5, max: 5, blk: 0, at: 0 };
  const clean = sanitizeExportDiagnostics(raw);
  assert.equal(clean.wait_ms, 0);
  assert.ok(clean.pages <= 1e5);
  assert.ok(clean.st.badkey);
});

test('an oversized payload stays compact or is refused', () => {
  const raw = wireSummary();
  for (let i = 0; i < 400; i += 1) raw.st[`stage_${i}`] = { n: 1, ms: 1, max: 1, blk: 0, at: 0 };
  raw.cp = Array.from({ length: 400 }, (_, i) => [`cp_${i}`, i]);
  const clean = sanitizeExportDiagnostics(raw);
  if (clean) assert.ok(JSON.stringify(clean).length <= EXPORT_DIAGNOSTICS_MAX_BYTES);
});

test('ordering is monotonic: a later run beats any snapshot of an earlier run', () => {
  const older = { started: 1000, seq: 900 };
  const newer = { started: 1001, seq: 1 };
  assert.ok(diagnosticsOrder(newer) > diagnosticsOrder(older));
  assert.ok(diagnosticsOrder({ started: 1000, seq: 3 }) > diagnosticsOrder({ started: 1000, seq: 2 }));
});

test('a delayed snapshot can never replace newer or terminal evidence', () => {
  const terminal = sanitizeExportDiagnostics(wireSummary({ seq: 9, terminal: 'failed' }));
  const delayed = sanitizeExportDiagnostics(wireSummary({ seq: 4 }));
  const record = { export_diagnostics: terminal, diag_order: diagnosticsOrder(terminal) };
  assert.equal(isStaleDiagnostics(record, delayed), true);
  assert.equal(isStaleDiagnostics(record, terminal), true);
  assert.equal(effectiveDiagnostics(record, delayed).terminal, 'failed');
  const next = sanitizeExportDiagnostics(wireSummary({ seq: 10 }));
  assert.equal(isStaleDiagnostics(record, next), false);
});

function fakeEntities(record) {
  const calls = { update: [], updateMany: [] };
  return {
    calls,
    MonitoredOperation: {
      filter: async () => [record],
      update: async (id, data) => { calls.update.push({ id, data }); },
      updateMany: async (query, change) => { calls.updateMany.push({ query, change }); },
    },
  };
}

test('the diagnostics write is one conditional update and never throws', async () => {
  const entities = fakeEntities({ id: 'op1' });
  const summary = sanitizeExportDiagnostics(wireSummary());
  assert.equal(await writeExportDiagnostics(entities, { id: 'op1' }, summary), true);
  const { query, change } = entities.calls.updateMany[0];
  assert.equal(query.id, 'op1');
  assert.ok(query.$or.some((c) => c.diag_order?.$lt));
  assert.equal(change.$set.diag_order, diagnosticsOrder(summary));
  const broken = { MonitoredOperation: { updateMany: async () => { throw new Error('db'); } } };
  assert.equal(await writeExportDiagnostics(broken, { id: 'op1' }, summary), false);
});

test('progress and completion persist diagnostics without changing the operation outcome', async () => {
  const record = { id: 'op1', operation_id: 'op1', state: 'running', stage_timeline: [] };
  const entities = fakeEntities(record);
  const client = { asServiceRole: { entities } };
  const summary = wireSummary();
  const progress = await reportOperationProgress(client, { operation_id: 'op1', stage: 'capture', diagnostics: summary });
  assert.equal(progress.recorded, true);
  assert.equal(entities.calls.update[0].data.current_stage, 'capture');
  assert.equal(entities.calls.updateMany.length, 1);
  const done = await completeOperation(client, { operation_id: 'op1', diagnostics: summary });
  assert.equal(done.recorded, true);
  const completion = entities.calls.update.at(-1).data;
  assert.equal(completion.state, 'completed');
  assert.ok(!('export_diagnostics' in completion), 'diagnostics are written by the separate conditional update only');
});

test('a progress report with no or invalid diagnostics behaves exactly as before', async () => {
  const entities = fakeEntities({ id: 'op1', state: 'running' });
  const client = { asServiceRole: { entities } };
  assert.equal((await reportOperationProgress(client, { operation_id: 'op1', stage: 'capture' })).recorded, true);
  assert.equal((await reportOperationProgress(client, { operation_id: 'op1', stage: 'upload', diagnostics: { v: 9 } })).recorded, true);
  assert.equal(entities.calls.updateMany.length, 0);
});

test('a stale diagnostics-bearing progress report is ignored and does not move the stage back', async () => {
  const stored = sanitizeExportDiagnostics(wireSummary({ seq: 9 }));
  const entities = fakeEntities({ id: 'op1', state: 'running', export_diagnostics: stored, diag_order: diagnosticsOrder(stored) });
  const client = { asServiceRole: { entities } };
  const result = await reportOperationProgress(client, { operation_id: 'op1', stage: 'capture', diagnostics: wireSummary({ seq: 2 }) });
  assert.equal(result.stale, true);
  assert.equal(entities.calls.update.length, 0);
});

/* ── integration with incidents and the export pipeline (source contracts) ── */

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('a failed export carries its timing summary into the incident occurrence', () => {
  assert.match(read('base44/shared/systemHealth/operationMonitor.js'), /export_diagnostics: record\.operation_type === OPERATION_TYPE\.REPORT_EXPORT \? exportDiagnostics : null/);
  assert.match(read('base44/shared/systemHealth/documentFailureIncident.js'), /exportDiagnostics: exportDiagnostics \|\| record\.export_diagnostics/);
  assert.match(read('base44/shared/systemHealth/incidentRecorder.js'), /\.\.\.\(export_diagnostics \? \{ export_diagnostics \} : \{\}\)/);
  assert.match(read('base44/functions/runSystemHealthWatchdog/entry.ts'), /export_diagnostics: op\.operation_type === 'report_export'/);
});

test('the occurrence and operation schemas declare the diagnostics fields', () => {
  assert.match(read('base44/entities/MonitoredOperation.jsonc'), /"export_diagnostics"/);
  assert.match(read('base44/entities/MonitoredOperation.jsonc'), /"diag_order"/);
  assert.match(read('base44/entities/IncidentOccurrence.jsonc'), /"export_diagnostics"/);
});

test('the export hook ends the recorder on every outcome and sends the summary with existing reports only', () => {
  const hook = read('src/components/report/client/useClientReportPdfExport.js');
  const terminals = hook.match(/finishDiagnostics\(diagnosticsRef, '(completed|failed|pending)'\)/g) || [];
  assert.ok(terminals.length >= 8, `expected every terminal path to finish diagnostics, found ${terminals.length}`);
  assert.doesNotMatch(hook, /invoke\('manageMonitoredOperation', \{ action: 'diagnostics'/);
  assert.match(hook, /diagnostics: diagnosticsRef\.current\?\.attach\(\) \|\| undefined/);
});

test('instrumentation does not alter capture fidelity, scale or timeouts', () => {
  const capture = read('src/components/library/compositionCapture.js');
  assert.match(capture, /setTimeout\(done, 4000\)/);
  assert.match(capture, /setTimeout\(done, 6000\)/);
  assert.match(capture, /RENDER_SCALE/);
  assert.match(capture, /checkReportFrame/);
});

/* ── administrator brief ──────────────────────────────────────────────────── */

test('the diagnostic brief separates waiting, blocked and unknown, and names the open stage', async () => {
  const { describeExportTiming } = await import('../src/components/admin/system-health/exportTimingBrief.js');
  const { rec, clock } = recorder();
  rec.begin('raster_first'); clock.advance(9000);
  const supported = sanitizeExportDiagnostics(JSON.parse(JSON.stringify(rec.snapshot())));
  const text = describeExportTiming(supported).join('\n');
  assert.match(text, /Stages still open: raster_first/);
  assert.match(text, /Last stage completed: none recorded/);
  assert.match(text, /not reported by this browser, so page blocking cannot be judged/);
  assert.doesNotMatch(text, /page blocked/);
  assert.deepEqual(describeExportTiming(null), []);
  rec.finish('failed');
});

test('the administrator incident read re-sanitises the stored summary and the brief renders it', () => {
  assert.match(read('base44/functions/manageSystemHealthIncident/entry.ts'), /export_diagnostics: sanitizeExportDiagnostics\(focus\.export_diagnostics\)/);
  assert.match(read('src/components/admin/system-health/diagnosticBriefBuilder.js'), /describeExportTiming\(o\.export_diagnostics\)/);
});
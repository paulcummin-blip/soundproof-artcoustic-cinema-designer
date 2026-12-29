// GUARDIAN-02 — continuous read-only monitoring.
// Real: the monitor, its store, the briefing, the watchdog, the scheduled function and the
// System Health recorder with its notification rules. Replaced: the entity layer (in memory)
// and SendEmail (captured). No AI, no live email and no real database is reached.
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { transformSync } from 'esbuild';
import test from 'node:test';
import assert from 'node:assert/strict';

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('npm:@base44/sdk')) return { url: 'data:text/javascript,export const createClientFromRequest=()=>globalThis.__healthClient', shortCircuit: true };
    if (specifier === 'base44:runtime') return { url: 'data:text/javascript,export const waitUntil=()=>{};export const secrets={get:()=>null}', shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!url.endsWith('.ts')) return next(url, context);
    return { format: 'module', shortCircuit: true, source: transformSync(readFileSync(new URL(url), 'utf8'), { loader: 'ts', format: 'esm' }).code };
  },
});

const { createGuardianMonitor, MONITOR_LIMITS } = await import('../base44/shared/guardian/monitor.js');
const { createMonitorStore, createPreviewStore } = await import('../base44/shared/guardian/monitorStore.js');
const { buildGuardianBriefing } = await import('../base44/shared/guardian/briefing.js');
const { checkGuardianMonitor, STALL_AFTER_MS } = await import('../base44/shared/systemHealth/guardianWatch.js');
const { recordSystemIncident } = await import('../base44/shared/systemHealth/incidentRecorder.js');
const { createHealthClient } = await import('./fixtures/healthStore.mjs');

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const MINUTE = 60000;
const START = Date.parse('2026-12-23T20:00:00.000Z');
const OWN = ['GuardianAssessment', 'GuardianMonitorState', 'GuardianControl', 'GuardianAuditEvent'];

function world() {
  const health = createHealthClient([...OWN, 'DocumentApiSpend', 'MonitoredOperation', 'AccessJourney', 'TurnoverRewardSyncRun', 'Stage1PlacementCache', 'Proposal']);
  let clock = START;
  let seq = 0;
  const store = createMonitorStore(health.client);
  const rows = (name) => [...health.entities[name].rows.values()];
  const w = {
    ...health, store, rows,
    now: () => clock,
    advance: (ms) => { clock += ms; },
    monitor: (options = {}) => createGuardianMonitor({ store: options.store || store, now: () => clock, random: () => `run-${seq += 1}`, ...options }),
    briefing: () => buildGuardianBriefing({ store, now: () => clock }),
    state: () => rows('GuardianMonitorState')[0],
    watch: (record = recordSystemIncident) => checkGuardianMonitor(health.client, clock, record),
    /** An occurrence and its incident, in the shape the recorder writes them. */
    fail(fields = {}) {
      const n = seq += 1;
      const timestamp = new Date(clock - (fields.ago ?? 5 * MINUTE)).toISOString();
      const row = {
        id: `occ-${n}`, incident_id: `inc-${n}`, incident_reference: `INC-${n}`, timestamp, component: 'user_experience',
        operation: 'function:sharedEngineeringPersistence', error_code: 'DATA_REQUEST_FAILED', failure_mechanism: 'DATA_REQUEST_FAILED',
        severity: 'high', runtime_environment: 'production', http_status: 503, user_blocked: null, page_path: '/RoomDesigner',
        error_detail: 'Request failed. HTTP status: 503.', diagnostic_summary: 'An application data request failed.',
        account_id: 'acct-a', account_name: 'Dealer A', project_id: 'proj-a', project_name: 'Cinema A', version_id: 'ver-a', test_run_id: null, ...fields,
      };
      delete row.ago;
      health.entities.IncidentOccurrence.rows.set(row.id, row);
      health.entities.SystemHealthIncident.rows.set(row.incident_id, {
        id: row.incident_id, incident_reference: row.incident_reference, incident_status: 'open', last_detected_at: row.timestamp,
        recovery_successful: false, notification_status: 'sent', ...(fields.incident || {}),
      });
      return row;
    },
    patternOf: (row) => rows('GuardianAssessment').find((a) => a.occurrence_id === row.id && a.status === 'completed')?.pattern,
  };
  return w;
}

const poll = { operation: 'poll:getEffectivePromotion', failure_mechanism: 'BACKGROUND_DATA_REQUEST_FAILED', severity: 'low', page_path: '/Projects', http_status: null, error_detail: 'Network Error', project_id: null, version_id: null };

test('a genuine dealer failure is assessed and put in front of the administrator', async () => {
  const w = world();
  const row = w.fail({ operation: 'project-opening', error_code: 'PROJECT_LOAD_FAILED', user_blocked: true, http_status: null, error_detail: 'Restore stage failed', diagnostic_summary: 'The selected project could not be loaded.' });
  assert.equal((await w.monitor().run()).assessed, 1);
  assert.equal(w.patternOf(row).impact, 'interrupted');
  const [item] = (await w.briefing()).items;
  assert.equal(item.level, 'action');
  assert.deepEqual([item.dealer, item.project, item.what, item.recovered], ['Dealer A', 'Cinema A', 'The selected project could not be loaded.', false]);
  assert.equal(item.cause, null, 'an unsupported cause is not suggested');
});

test('harmless background polling is assessed but never presented as needing attention', async () => {
  const w = world();
  const row = w.fail(poll);
  await w.monitor().run();
  assert.equal(w.patternOf(row).impact, 'background');
  const briefing = await w.briefing();
  assert.deepEqual(briefing.items, []);
  assert.equal(briefing.counts.background, 1);
});

test('a recovered persistence interruption differs from an unresolved one', async () => {
  const w = world();
  const recovered = w.fail({ ago: 20 * MINUTE });
  const unresolved = w.fail({ project_id: 'proj-b', version_id: 'ver-b', account_id: 'acct-b', operation: 'function:publishEngineering', ago: 20 * MINUTE });
  const op = (id, fields) => w.entities.MonitoredOperation.rows.set(id, { id, operation_type: 'report_export', state: 'completed', started_at: new Date(w.now() - 10 * MINUTE).toISOString(), ...fields });
  op('later', { project_id: 'proj-a', version_id: 'ver-a' });
  op('other-version', { project_id: 'proj-b', version_id: 'ver-other' });
  op('failed', { project_id: 'proj-b', version_id: 'ver-b', state: 'failed' });
  await w.monitor().run();
  assert.equal(w.patternOf(recovered).recovery, 'recovered');
  assert.equal(w.patternOf(unresolved).recovery, 'not_established', 'another version or a failed operation proves nothing');
});

test('recovery that happens after the assessment is shown without rewriting it', async () => {
  const w = world();
  const row = w.fail({ user_blocked: true });
  await w.monitor().run();
  assert.equal((await w.briefing()).items[0].level, 'action');
  const stored = JSON.stringify(w.rows('GuardianAssessment'));
  w.advance(5 * MINUTE);
  w.entities.MonitoredOperation.rows.set('later', { id: 'later', operation_type: 'report_export', state: 'completed', project_id: row.project_id, version_id: row.version_id, started_at: new Date(w.now()).toISOString() });
  assert.deepEqual((await w.briefing()).items, []);
  assert.equal(JSON.stringify(w.rows('GuardianAssessment')), stored);
});

test('repeats are recognised by project, dealer and across dealers, and shown once', async () => {
  const one = world();
  for (let i = 0; i < 3; i += 1) one.fail({ ago: (30 - i) * MINUTE, incident_id: 'inc-shared' });
  await one.monitor().run();
  const last = one.rows('GuardianAssessment').at(-1).pattern;
  assert.deepEqual([last.recurrence, last.occurrences, last.dealers], ['one_project', 3, 1]);
  assert.equal(one.rows('GuardianAssessment').length, 3, 'every occurrence keeps its own assessment');
  assert.equal((await one.briefing()).items.length, 1);

  const dealer = world();
  dealer.fail(); const second = dealer.fail({ project_id: 'proj-z' });
  await dealer.monitor().run();
  assert.equal(dealer.patternOf(second).recurrence, 'one_dealer');

  const many = world();
  many.fail(); const other = many.fail({ account_id: 'acct-b', project_id: 'proj-b', version_id: 'ver-b' });
  await many.monitor().run();
  assert.deepEqual([many.patternOf(other).recurrence, many.patternOf(other).dealers], ['multiple_dealers', 2]);
  assert.equal((await many.briefing()).items[0].level, 'action');
});

test('unrelated failures are never joined by a shared status or a generic message', async () => {
  const w = world();
  const isolated = [
    w.fail({ operation: 'function:sharedEngineeringPersistence' }),
    w.fail({ operation: 'function:readIssuedProjectDocuments', account_id: 'acct-b' }),
    // The same lost connection at two dealers is two connections, not one common fault.
    w.fail({ operation: 'function:getEffectivePromotion', http_status: null, error_detail: 'Network Error' }),
    w.fail({ operation: 'function:getEffectivePromotion', http_status: null, error_detail: 'Network Error', account_id: 'acct-b' }),
  ];
  const blank = { operation: 'async-action', error_code: 'UNHANDLED_REJECTION', http_status: null, error_detail: null };
  const generic = [w.fail(blank), w.fail({ ...blank, account_id: 'acct-b' })];
  await w.monitor().run();
  for (const row of isolated) assert.equal(w.patternOf(row).recurrence, 'isolated', row.operation);
  for (const row of generic) assert.equal(w.patternOf(row).recurrence, 'not_comparable');
});

test('Preview activity, test runs and Guardian\'s own incidents are kept apart', async () => {
  const w = world();
  const preview = w.fail({ runtime_environment: 'preview', user_blocked: true });
  w.fail({ test_run_id: 'run-1' });
  w.fail({ component: 'guardian', operation: 'guardian:monitor', error_code: 'GUARDIAN_MONITORING_STALLED' });
  const result = await w.monitor().run();
  assert.deepEqual([result.assessed, result.skipped], [1, 2]);
  assert.equal(w.patternOf(preview).impact, 'preview_only');
  assert.deepEqual((await w.briefing()).items, []);
});

test('processing is incremental, bounded and never repeats an occurrence', async () => {
  const w = world();
  w.fail({ ago: 3 * 86400000 });
  const same = new Date(w.now() - 30 * MINUTE).toISOString();
  for (let i = 0; i < MONITOR_LIMITS.batch + 10; i += 1) w.fail({ timestamp: i < 3 ? same : undefined, ago: (25 * 60 - i) * 1000 });
  for (const row of w.rows('IncidentOccurrence')) if (!row.timestamp) row.timestamp = new Date(w.now() - 20 * MINUTE).toISOString();
  const tooNew = w.fail({ ago: 30 * 1000 });
  assert.equal((await w.monitor().run()).assessed, MONITOR_LIMITS.batch);
  assert.equal((await w.monitor().run()).assessed, 10);
  assert.equal((await w.monitor().run()).assessed, 0);
  w.advance(5 * MINUTE);
  assert.equal((await w.monitor().run()).assessed, 1, 'a fresh occurrence is taken once it has settled');
  assert.ok(w.patternOf(tooNew));
  const ids = w.rows('GuardianAssessment').map((a) => a.occurrence_id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids.length, MONITOR_LIMITS.batch + 11, 'history before the first lookback is not scanned');
});

test('two runs at once cannot both assess', async () => {
  const w = world();
  for (let i = 0; i < 5; i += 1) w.fail();
  await w.monitor().run();
  for (let i = 0; i < 5; i += 1) w.fail({ ago: 3 * MINUTE });
  const results = await Promise.all([w.monitor().run(), w.monitor().run()]);
  assert.deepEqual(results.map((r) => r.outcome).sort(), ['already_running', 'completed']);
  assert.equal(w.rows('GuardianAssessment').length, 10);
});

test('an occurrence an administrator already assessed is not assessed again', async () => {
  const w = world();
  const row = w.fail();
  w.entities.GuardianAssessment.rows.set('manual', { id: 'manual', assessment_id: 'gdn-1', occurrence_id: row.id, status: 'completed', trigger_type: 'administrator_recorded', requested_at: new Date(w.now()).toISOString() });
  assert.equal((await w.monitor().run()).assessed, 0);
  assert.equal(w.rows('GuardianAssessment').length, 1);
});

test('a failed assessment is recorded, retried, and never blocks the others', async () => {
  const w = world();
  const bad = w.fail(); const good = w.fail({ operation: 'function:projectSharePilot' });
  const { assessOccurrence } = await import('../base44/shared/guardian/diagnosticRules.js');
  const faulty = (row) => { if (row.id === bad.id) throw new Error('private detail'); return assessOccurrence(row); };
  const first = await w.monitor({ assess: faulty }).run();
  assert.deepEqual([first.outcome, first.assessed, first.failed], ['completed', 1, 1]);
  assert.ok(w.patternOf(good));
  const failed = w.rows('GuardianAssessment').find((a) => a.occurrence_id === bad.id);
  assert.deepEqual([failed.status, failed.failure_reason], ['failed', 'assessment_error']);
  assert.ok(!JSON.stringify(failed).includes('private detail'));
  assert.equal((await w.monitor().describe()).awaitingRetry, 1);
  await w.monitor().run();
  const again = w.rows('GuardianAssessment').filter((a) => a.occurrence_id === bad.id);
  assert.deepEqual(again.map((a) => a.status), ['failed', 'completed']);
  assert.equal(again[1].supersedes_assessment_id, again[0].assessment_id, 'the failure stays readable and is linked');

  const stuck = world();
  stuck.fail();
  for (let i = 0; i < 5; i += 1) await stuck.monitor({ assess: () => { throw new Error('x'); } }).run();
  assert.equal(stuck.rows('GuardianAssessment').length, MONITOR_LIMITS.attempts, 'attempts are limited');
});

test('an interrupted run is continued without loss or duplication', async () => {
  const w = world();
  for (let i = 0; i < 6; i += 1) w.fail({ ago: (20 - i) * MINUTE });
  // The process stops after three assessments: nothing after that is written, including its own finish.
  let written = 0;
  const dying = { ...w.store, createAssessment: async (data) => { if (written === 3) return new Promise(() => {}); written += 1; return w.store.createAssessment(data); } };
  w.monitor({ store: dying }).run();
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(w.rows('GuardianAssessment').length, 3);
  assert.equal((await w.monitor().run()).outcome, 'already_running', 'its lease is respected first');
  w.advance(15 * MINUTE);
  const next = await w.monitor().run();
  assert.deepEqual([next.outcome, next.assessed, next.skipped], ['completed', 3, 3]);
  assert.equal(new Set(w.rows('GuardianAssessment').map((a) => a.occurrence_id)).size, 6);
  assert.equal(w.state().interrupted_runs, 1);
});

test('a storage failure stops the run, is counted, and loses nothing', async () => {
  const w = world();
  w.fail({ ago: 9 * MINUTE }); w.fail();
  let calls = 0;
  const store = { ...w.store, createAssessment: async (data) => { calls += 1; if (calls === 2) throw new Error('unavailable'); return w.store.createAssessment(data); } };
  assert.equal((await w.monitor({ store }).run()).outcome, 'failed');
  assert.deepEqual([w.state().consecutive_failures, w.state().last_failure_reason, w.state().last_success_at ?? null], [1, 'monitoring_storage_unavailable', null]);
  assert.equal((await w.monitor().run()).assessed, 1);
  assert.equal(w.state().consecutive_failures, 0);
});

test('pause stops assessment, resume catches up, and invalid authority is refused', async () => {
  const w = world();
  const setControl = (patch) => w.entities.GuardianControl.rows.set('c', { id: 'c', record_key: 'guardian', enabled: true, authority_level: 1, ...patch });
  await w.monitor().run();
  setControl({ enabled: false });
  w.fail();
  assert.equal((await w.monitor().run()).outcome, 'paused');
  const status = await w.monitor().describe();
  assert.deepEqual([status.health, status.outstanding], ['paused', 1]);
  assert.equal(w.rows('GuardianAssessment').length, 0);
  assert.equal(w.entities.GuardianControl.rows.get('c').enabled, false, 'monitoring never resumes itself');
  setControl({});
  assert.equal((await w.monitor().run()).assessed, 1);
  w.fail({ ago: 3 * MINUTE });
  for (const level of [0, 2, 3, 'x']) {
    setControl({ authority_level: level });
    assert.equal((await w.monitor().run()).outcome, 'blocked', String(level));
  }
  const unreadable = { ...w.store, readControl: async () => { throw new Error('x'); } };
  assert.equal((await w.monitor({ store: unreadable }).run()).outcome, 'blocked');
  assert.equal(w.rows('GuardianAssessment').length, 1);
});

test('a pause during a run stops it at the next check', async () => {
  const w = world();
  for (let i = 0; i < 25; i += 1) w.fail();
  let written = 0;
  const store = { ...w.store, createAssessment: async (data) => {
    if ((written += 1) === 5) w.entities.GuardianControl.rows.set('c', { id: 'c', record_key: 'guardian', enabled: false, authority_level: 1 });
    return w.store.createAssessment(data);
  } };
  const result = await w.monitor({ store }).run();
  assert.deepEqual([result.outcome, result.assessed], ['paused', 10]);
});

test('monitoring can write nothing but its own two records', async () => {
  const w = world();
  w.entities.Project.rows.set('proj-a', { id: 'proj-a', name: 'Cinema A' });
  for (let i = 0; i < 4; i += 1) w.fail({ user_blocked: true });
  const protectedNames = Object.keys(w.entities).filter((name) => !['GuardianAssessment', 'GuardianMonitorState'].includes(name));
  const snapshot = () => JSON.stringify(protectedNames.map((name) => w.rows(name)));
  const before = snapshot();
  await w.monitor().run();
  await w.briefing();
  await w.monitor().describe();
  assert.equal(snapshot(), before);
  const writes = new Set(w.calls.filter((call) => /\.(create|update|updateMany|delete)/.test(call)));
  assert.deepEqual([...writes].sort(), ['GuardianAssessment.create', 'GuardianMonitorState.create', 'GuardianMonitorState.updateMany']);
  assert.equal(w.emails.length, 0);
  // The monitor holds a frozen list of methods, never the client, so there is nothing else to call.
  assert.ok(Object.isFrozen(w.store));
  assert.deepEqual(Object.keys(w.store).filter((key) => !/^(read|list)/.test(key)).sort(), ['claimRun', 'createAssessment', 'createState', 'finishRun', 'updateState']);
  const code = ['monitor.js', 'briefing.js', 'patterns.js', 'monitorStore.js'].map((file) => read(`../base44/shared/guardian/${file}`)).join('\n');
  assert.ok(!/InvokeLLM|SendEmail|agents\.|fetch\(|\.delete|functions\.invoke/.test(code), 'no AI, email, network, deletion or function call');
});

test('stored history carries no dealer, client or project identity', async () => {
  const w = world();
  w.fail({ client_name: 'Private Client', component_stack: 'private stack' });
  await w.monitor().run();
  assert.doesNotMatch(JSON.stringify(w.rows('GuardianAssessment')), /Dealer A|Cinema A|Private Client|private stack|acct-a|proj-a/);
});

test('the preview uses real evidence and records nothing', async () => {
  const w = world();
  w.fail({ user_blocked: true });
  const store = createPreviewStore(w.store);
  assert.equal((await createGuardianMonitor({ store, now: w.now, random: () => 'p' }).run()).assessed, 1);
  assert.equal((await buildGuardianBriefing({ store, now: w.now })).items.length, 1);
  assert.equal(w.calls.filter((call) => /\.(create|update)/.test(call)).length, 0);
});

test('the independent watchdog reports a stalled or failing monitor once, and Guardian never assesses it', async () => {
  const w = world();
  assert.deepEqual(await w.watch(), { health: 'not_started', reported: false });
  await w.monitor().run();
  w.advance(STALL_AFTER_MS - MINUTE);
  assert.equal((await w.watch()).health, 'active');
  w.advance(2 * MINUTE);
  assert.deepEqual(await w.watch(), { health: 'stalled', reported: true });
  for (let i = 0; i < 10; i += 1) { w.advance(5 * MINUTE); assert.equal((await w.watch()).reported, false); }
  assert.equal(w.emails.length, 1);
  assert.equal(w.rows('SystemHealthIncident')[0].component, 'guardian');
  // Timestamps come from the real recorder, so place the record inside the run's window.
  for (const row of w.rows('IncidentOccurrence')) w.entities.IncidentOccurrence.rows.set(row.id, { ...row, timestamp: new Date(w.now() - 5 * MINUTE).toISOString() });
  const result = await w.monitor().run();
  assert.deepEqual([result.assessed, result.skipped], [0, 1]);
  assert.equal((await w.watch()).health, 'active');

  const failing = world();
  const broken = { ...failing.store, listOccurrencesAfter: async () => { throw new Error('x'); } };
  for (let i = 0; i < 3; i += 1) { await failing.monitor({ store: broken }).run(); failing.advance(15 * MINUTE); }
  assert.deepEqual(await failing.watch(), { health: 'failing', reported: true });
});

test('a report the watchdog could not record is tried again, and a pause is not a fault', async () => {
  const w = world();
  await w.monitor().run();
  w.advance(STALL_AFTER_MS + MINUTE);
  assert.equal((await w.watch(async () => null)).reported, false);
  w.entities.GuardianControl.rows.set('c', { id: 'c', record_key: 'guardian', enabled: false, authority_level: 1 });
  assert.deepEqual(await w.watch(), { health: 'paused', reported: false });
  w.entities.GuardianControl.rows.clear();
  assert.equal((await w.watch()).reported, true);
});

test('a genuine dealer failure still alerts at once while Guardian is paused, broken or absent', async () => {
  const failure = { component: 'user_experience', operation: 'project-opening', error_code: 'PROJECT_LOAD_FAILED', severity: 'high', account_id: 'acct-a', runtime_environment: 'production', diagnostic_summary: 'The selected project could not be loaded.' };
  const situations = {
    paused: (w) => w.entities.GuardianControl.rows.set('c', { id: 'c', record_key: 'guardian', enabled: false, authority_level: 1 }),
    broken: (w) => { for (const name of OWN) w.entities[name] = new Proxy({}, { get: () => async () => { throw new Error('guardian unavailable'); } }); },
    absent: (w) => { for (const name of OWN) delete w.entities[name]; },
  };
  for (const [name, arrange] of Object.entries(situations)) {
    const w = world();
    arrange(w);
    const result = await recordSystemIncident(w.client, failure);
    assert.equal(result.notification_status, 'sent', name);
    assert.equal(w.emails.length, 1, name);
    await recordSystemIncident(w.client, failure);
    assert.equal(w.emails.length, 1, `${name}: the repeat is recorded without a second email`);
    assert.equal(w.rows('IncidentOccurrence').length, 2, name);
  }
});

test('assessing an incident neither sends, repeats nor suppresses its alert; background polling stays quiet', async () => {
  const w = world();
  const quiet = await recordSystemIncident(w.client, { component: 'user_experience', operation: 'poll:getEffectivePromotion', error_code: 'DATA_REQUEST_FAILED', severity: 'low', account_id: 'acct-a', runtime_environment: 'production', page_path: '/Projects', error_detail: 'Network Error' });
  assert.equal(quiet.notification_status, 'skipped');
  await recordSystemIncident(w.client, { component: 'user_experience', operation: 'function:getEffectivePromotion', error_code: 'DATA_REQUEST_FAILED', severity: 'high', account_id: 'acct-a', runtime_environment: 'production' });
  assert.equal(w.emails.length, 1, 'a quiet event never uses up the alert for a real one');
  const groups = JSON.stringify(w.rows('SystemHealthIncident'));
  const real = createGuardianMonitor({ store: w.store, now: () => Date.now() + 5 * MINUTE });
  assert.equal((await real.run()).assessed, 2);
  assert.equal(w.emails.length, 1);
  assert.equal(JSON.stringify(w.rows('SystemHealthIncident')), groups);
});

test('the watchdog keeps working when Guardian\'s records cannot be read', async () => {
  const w = world();
  w.entities.GuardianMonitorState.filter = async () => { throw new Error('x'); };
  globalThis.__healthClient = { ...w.client, auth: { me: async () => ({ id: 'a', role: 'admin' }) } };
  const { default: watchdog } = await import('../base44/functions/runSystemHealthWatchdog/entry.ts');
  const body = await (await watchdog(new Request('https://app/x', { method: 'POST' }))).json();
  assert.equal(body.success, true);
  assert.equal(body.guardian, undefined);
  assert.doesNotMatch(read('../base44/shared/systemHealth/guardianWatch.js'), /from '.*guardian\//, 'the watch does not depend on Guardian code');
});

test('the scheduled function refuses everyone but an administrator', async () => {
  const w = world();
  w.fail();
  const { default: run } = await import('../base44/functions/runGuardianMonitor/entry.ts');
  const as = async (user) => { globalThis.__healthClient = { ...w.client, auth: { me: async () => user } }; return run(new Request('https://app/x', { method: 'POST' })); };
  assert.equal((await as(null)).status, 401);
  assert.equal((await as({ id: 'd', role: 'user' })).status, 403);
  assert.equal(w.calls.length, 0);
  assert.equal((await as({ id: 'a', role: 'admin' })).status, 200);
});

test('the server and the administrator\'s screen apply identical diagnostic rules', () => {
  assert.equal(read('../base44/shared/guardian/diagnosticRules.js').trim(), read('../src/components/admin/system-health/guardianAssessment.js').trim());
});

test('the schedule runs every fifteen minutes and calls only the monitor', () => {
  const workflow = JSON.parse(read('../base44/workflows/Guardian Monitoring.jsonc'));
  assert.equal(workflow.trigger.config.cron_expression, '*/15 * * * *');
  assert.deepEqual(workflow.definition.do.map((task) => Object.values(task)[0].with.function_name), ['runGuardianMonitor']);
});
test('scheduled cost monitoring records and emails one admin alert for the whole document', async () => {
  const w = world();
  const key='a'.repeat(64);
  for(const [id,input,output] of [['n',35000,3000],['p',20000,3000]]) {
    w.entities.DocumentApiSpend.rows.set(id, {id, document_key:key, document_type:'technical_report', stage:id, project_id:'proj-a', account_id:'acct-a', version_id:'ver-a', runtime_environment:'preview', monitor_state:'pending', calls:[{requested_model:'gpt-6.3-astra',returned_model:'gpt-6.3-astra',provider_response_id:id,usage:{input_tokens:input,output_tokens:output,cached_input_tokens:0,cache_write_tokens:0}}]});
  }
  globalThis.__healthClient={...w.client,auth:{me:async()=>({id:'a',role:'admin'})}};
  const {default:run}=await import('../base44/functions/runGuardianMonitor/entry.ts');
  const response=await run(new Request('https://app/x',{method:'POST'}));
  assert.equal(response.status,200);
  const result=await response.json();
  assert.equal(result.document_spend.alerted,1);
  assert.equal(w.emails.length,1);
  assert.ok(w.rows('SystemHealthIncident').some(r=>r.error_code==='DOCUMENT_API_COST_EXCEEDED' || r.notification_group_key?.startsWith('DOCUMENT_API_COST_EXCEEDED:')));
  await run(new Request('https://app/x',{method:'POST'}));
  assert.equal(w.emails.length,1);
});

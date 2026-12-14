// ACCESS — login and application-startup monitoring (System Health). Isolated, in-memory fixtures only: no
// Production record, no real invitation and no real email is touched.
// Run: node --test test/access-journey-monitoring.test.mjs
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { transformSync } from 'esbuild';

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('npm:@base44/sdk')) return {
      url: 'data:text/javascript,export const createClientFromRequest=()=>globalThis.__healthClient', shortCircuit: true,
    };
    if (specifier === 'base44:runtime') return {
      url: 'data:text/javascript,export const waitUntil=(p)=>{(globalThis.__deferred||=[]).push(Promise.resolve(p).catch(()=>{}));};export const secrets={get:()=>null}',
      shortCircuit: true,
    };
    if (specifier === '@/api/base44Client') return {
      url: 'data:text/javascript,export const base44={functions:{invoke:(n,p)=>globalThis.__invoke(n,p)}}', shortCircuit: true,
    };
    if (specifier === '@/components/systemHealth/clientExperienceMonitor') return {
      url: 'data:text/javascript,export const frontendBuildId="build-test-1"', shortCircuit: true,
    };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.endsWith('.ts')) return {
      format: 'module',
      source: transformSync(readFileSync(new URL(url), 'utf8'), { loader: 'ts', format: 'esm' }).code,
      shortCircuit: true,
    };
    return next(url, context);
  },
});

// Minimal browser surface for the client monitor.
const tabStorage = new Map();
globalThis.sessionStorage = {
  getItem: (k) => (tabStorage.has(k) ? tabStorage.get(k) : null),
  setItem: (k, v) => { tabStorage.set(k, String(v)); },
  removeItem: (k) => { tabStorage.delete(k); },
};
globalThis.window = globalThis;
globalThis.location = { hostname: 'soundproofcinemadesigner.com', pathname: '/Projects' };
globalThis.document = { visibilityState: 'visible' };

const getAccountAccessContext = (await import('../base44/functions/getAccountAccessContext/entry.ts')).default;
const recordAccessJourney = (await import('../base44/functions/recordAccessJourney/entry.ts')).default;
const recordPlatformAuthEvent = (await import('../base44/functions/recordPlatformAuthEvent/entry.ts')).default;
const { resetAccessDenialDedupe } = await import('../base44/shared/systemHealth/authIncident.js');
const journeyLib = await import('../base44/shared/systemHealth/accessJourney.js');
const { classifyAccessOutcome } = await import('../base44/shared/systemHealth/accessJourneyPolicy.js');
const client = await import('../src/lib/accessJourney.js');
const { createHealthClient, incidents, occurrences } = await import('./fixtures/healthStore.mjs');

const PORTAL = 'ARTCOUSTIC_PARTNER_PORTAL';
const httpError = (status) => Object.assign(new Error(`Request failed with status code ${status}`), { response: { status } });

// A world with a Richer Sounds master account, an ordinary store, an ordinary active dealer, a suspended
// dealer and an unlinked user. Tables reject the object form of filter() like the older bundled SDK.
function world({ rsStatus = 'approved' } = {}) {
  const env = createHealthClient(['AccessJourney', 'User', 'AccountMembership', 'ExternalAccountLink', 'AccountUserAudit']);
  const { entities } = env;
  const ctl = { masterLookupFailures: 0 };
  for (const [name, table] of Object.entries(entities)) {
    const original = table.filter.bind(table);
    table.filter = async (query, a, ...rest) => {
      if (a && typeof a === 'object') throw httpError(400);
      if (name === 'ExternalAccountLink' && query?.account_id?.$in && ctl.masterLookupFailures > 0) {
        ctl.masterLookupFailures -= 1; throw httpError(503);
      }
      return original(query, a, ...rest);
    };
  }
  const put = (name, row) => entities[name].rows.set(row.id, { created_date: '2026-11-24T10:00:00.000Z', ...row });
  put('Account', { id: 'acct-93', name: 'Custom Install - 93', dealer_group: 'RICHER_SOUNDS', status: 'inactive', soundproof_eligible: true });
  put('ExternalAccountLink', { id: 'link-93', account_id: 'acct-93', source_system: PORTAL, external_account_number: '93', portal_dealer_account_id: 'pda-93', partner_user_id: 'pu-93', active: true });
  put('Account', { id: 'acct-rs1', name: 'Richer Sounds Store', dealer_group: 'RICHER_SOUNDS', status: 'inactive', soundproof_eligible: true, rs_approval_status: rsStatus });
  put('ExternalAccountLink', { id: 'link-rs1', account_id: 'acct-rs1', source_system: PORTAL, external_account_number: '101', portal_dealer_account_id: 'pda-101', partner_user_id: 'pu-101', active: true });
  put('Account', { id: 'acct-other', name: 'Other Dealer', dealer_group: 'OTHER_DEALER', status: 'active', soundproof_eligible: true });
  put('Account', { id: 'acct-susp', name: 'Suspended Dealer', dealer_group: 'OTHER_DEALER', status: 'suspended', soundproof_eligible: true });
  const claim = (accountId, userId, email, jti) => {
    put('User', { id: userId, email, full_name: 'Dean Test', role: 'user', is_verified: true });
    put('AccountMembership', { id: `m-${userId}`, account_id: accountId, email, membership_role: 'dealer_admin', access_level: 'FULL_ACCESS', is_account_admin: true, status: 'pending', portal_activation_request_id: jti });
    put('AccountUserAudit', { id: `a-${userId}`, account_id: accountId, actor_user_id: 'portal', action: 'PORTAL_ACTIVATION_REQUESTED', target_email: email, occurred_at: '2026-11-24T10:00:00.000Z', details: { portal_activation_request_id: jti, purpose: 'activate', admin_email: email, phase: 'completed' } });
  };
  claim('acct-93', 'u-93', 'dean@example.test', 'pu-93:nonce-1');
  claim('acct-rs1', 'u-rs1', 'manager@example.test', 'pu-101:nonce-1');
  put('User', { id: 'u-other', email: 'member@other.test', full_name: 'Member Other', role: 'user', is_verified: true, account_id: 'acct-other', soundproof_access_enabled: true });
  put('AccountMembership', { id: 'm-other', account_id: 'acct-other', user_id: 'u-other', email: 'member@other.test', membership_role: 'full_access', access_level: 'FULL_ACCESS', status: 'active' });
  put('User', { id: 'u-susp', email: 'member@susp.test', full_name: 'Member Susp', role: 'user', is_verified: true, account_id: 'acct-susp', soundproof_access_enabled: true });
  put('AccountMembership', { id: 'm-susp', account_id: 'acct-susp', user_id: 'u-susp', email: 'member@susp.test', membership_role: 'full_access', access_level: 'FULL_ACCESS', status: 'active' });
  put('User', { id: 'u-nolink', email: 'nobody@nowhere.test', full_name: 'No Link', role: 'user', is_verified: true });
  put('User', { id: 'u-admin', email: 'admin@test.invalid', full_name: 'Admin', role: 'admin', is_verified: true });
  const rows = (n) => [...entities[n].rows.values()];
  return { ...env, ctl, put, rows, row: (n, id) => entities[n].rows.get(id), journeys: () => rows('AccessJourney') };
}

const drain = async () => { const d = globalThis.__deferred || []; globalThis.__deferred = []; await Promise.all(d); };
const reset = () => { resetAccessDenialDedupe(); journeyLib.resetJourneyThrottle(); globalThis.__deferred = []; tabStorage.clear(); };

// Server: the real getAccountAccessContext handler, as the browser calls it. `journey` adds the start fields.
async function access(w, userId, ref, extra = { journey: true }) {
  w.client.auth.me = async () => w.row('User', userId);
  globalThis.__healthClient = w.client;
  const res = await getAccountAccessContext(new Request('https://x.invalid', { method: 'POST', body: JSON.stringify({ correlation_id: ref, ...extra }) }));
  const body = await res.json();
  await drain();
  return { status: res.status, body };
}
// Server: the real recordAccessJourney handler, as the browser reports its own journey.
async function report(w, userId, body) {
  w.client.auth.me = async () => w.row('User', userId);
  globalThis.__healthClient = w.client;
  const res = await recordAccessJourney(new Request('https://x.invalid', { method: 'POST', body: JSON.stringify(body) }));
  return { status: res.status, body: await res.json() };
}
const journeyWrites = (w) => w.calls.filter((c) => /^AccessJourney\.(create|update|updateMany)$/.test(c)).length;
const journeyCalls = (w) => w.calls.filter((c) => c.startsWith('AccessJourney.')).length;
const byRef = (w, ref) => w.journeys().find((j) => j.attempt_ref === ref);

// Browser: the real client monitor, wired to the real server handlers of one world.
function browserOn(w, userId) {
  globalThis.__invoke = async (name, payload) => {
    assert.equal(name, 'recordAccessJourney');
    const result = await report(w, userId, payload);
    return { data: result.body };
  };
}
const settle = () => new Promise((r) => setImmediate(r));

// ---- 1. Successful login and application entry ----------------------------------------------------

test('1. successful entry is recorded once, at arrival, and adds nothing to the login path', async () => {
  reset();
  const w = world();
  const { status, body } = await access(w, 'u-other', 'attempt-0001-ok');
  assert.equal(status, 200); assert.equal(body.allowed, true);
  assert.equal(journeyCalls(w), 0, 'an allowed access check makes no System Health request at all');

  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    browserOn(w, 'u-other');
    assert.ok(client.beginAccessJourney({ attemptRef: 'attempt-0001-ok', hasToken: true }));
    client.journeyStage('session_established'); client.journeyStage('access_context_resolved');
    client.journeyLanded();
    mock.timers.tick(client.SETTLE_MS); await settle(); await settle();
  } finally { mock.timers.reset(); }
  const row = byRef(w, 'attempt-0001-ok');
  assert.equal(row.status, 'succeeded'); assert.equal(row.classification, 'SUCCESS');
  assert.equal(row.user_id, 'u-other'); assert.ok(row.arrived_at);
  assert.ok(row.stages.some((s) => s.stage === 'landing_rendered'));
  // Overhead of one successful entry: 1 duplicate check + 1 recovery check (reads) and 1 create (write).
  assert.deepEqual(w.calls.filter((c) => c.startsWith('AccessJourney.')), ['AccessJourney.filter', 'AccessJourney.filter', 'AccessJourney.create']);
  // The tab is now "entered": a reload tracks nothing and sends nothing.
  assert.equal(client.beginAccessJourney({ attemptRef: 'attempt-0002-reload', hasToken: true }), null);
});

// ---- 2. Incorrect credentials, where observable ----------------------------------------------------

test('2. provider sign-in retries are visible only as a count; credentials themselves are not observable', async () => {
  reset();
  const w = world();
  globalThis.__invoke = async () => { throw new Error('no request may be made before authentication'); };
  client.noteLoginRedirect();
  tabStorage.set('sp_access_journey_v1', JSON.stringify({ ...JSON.parse(tabStorage.get('sp_access_journey_v1')), lastRedirectAt: 0 }));
  client.noteLoginRedirect();
  assert.equal(JSON.parse(tabStorage.get('sp_access_journey_v1')).redirects, 2);
  assert.equal(journeyCalls(w), 0, 'nothing is recorded, and no unauthenticated endpoint exists to receive it');

  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    browserOn(w, 'u-other');
    const j = client.beginAccessJourney({ attemptRef: 'attempt-0003-retry', hasToken: true });
    assert.equal(j.entryType, 'login'); assert.equal(client.journeyRequestFields().prior_login_redirects, 2);
    client.journeyLanded(); mock.timers.tick(client.SETTLE_MS); await settle(); await settle();
  } finally { mock.timers.reset(); }
  const row = byRef(w, 'attempt-0003-retry');
  assert.equal(row.prior_login_redirects, 2); assert.equal(row.entry_type, 'login');
  const summary = await journeyLib.summariseJourneys(w.client);
  assert.equal(summary.totals.succeeded_after_provider_retry, 1);
  assert.ok(!JSON.stringify(w.journeys()).match(/password|token|credential/i));
});

// ---- 3. Successful authentication followed by account verification failure -------------------------

test('3. authenticated but not linked to an account: commercial access failure with a retrievable reference', async () => {
  reset();
  const w = world();
  const { status, body } = await access(w, 'u-nolink', 'attempt-0004-nolink');
  assert.equal(status, 403); assert.equal(body.allowed, false);
  const row = byRef(w, 'attempt-0004-nolink');
  assert.equal(row.status, 'failed'); assert.equal(row.failure_kind, 'commercial_access_failure');
  assert.ok(['ACCOUNT_RESOLUTION_FAILURE', 'MEMBERSHIP_VERIFICATION_FAILURE'].includes(row.classification), row.classification);
  assert.equal(row.reason, body.reason); assert.equal(row.user_id, 'u-nolink');
  // The dealer is shown the stored incident reference, and the attempt carries the same one.
  assert.ok(body.incident_reference); assert.equal(row.incident_reference, body.incident_reference);
  const group = incidents(w.entities).find((i) => i.incident_reference === body.incident_reference);
  assert.equal(group.severity, 'medium'); assert.equal(w.emails.length, 0, 'a commercial failure raises no engineering alert');
  assert.ok(!/nobody@nowhere/.test(JSON.stringify(row)), 'no email address is stored');
});

// ---- 4. Temporary Richer Sounds approval verification failure --------------------------------------

test('4. temporary approval verification failure is a system fault, fail-closed, with the stored reference', async () => {
  reset();
  const w = world();
  w.ctl.masterLookupFailures = 99;
  const { status, body } = await access(w, 'u-rs1', 'attempt-0005-rsdown');
  assert.equal(status, 503); assert.equal(body.reason, 'RS_APPROVAL_VERIFICATION_UNAVAILABLE'); assert.equal(body.retryable, true);
  const row = byRef(w, 'attempt-0005-rsdown');
  assert.equal(row.classification, 'APPROVAL_VERIFICATION_UNAVAILABLE'); assert.equal(row.failure_kind, 'system_fault');
  assert.equal(row.status, 'failed'); assert.equal(row.http_status, 503);
  assert.equal(row.incident_reference, body.incident_reference);
  assert.ok(row.stages.some((s) => s.stage === 'approval_verification'));
  assert.equal(incidents(w.entities).find((i) => i.incident_reference === body.incident_reference).severity, 'high');
  assert.notEqual(w.row('Account', 'acct-rs1').status, 'active', 'nothing was activated');
});

// ---- 5. Incomplete first-admin activation ----------------------------------------------------------

test('5. first-admin activation that did not complete is identified and leaves the membership untouched', async () => {
  reset();
  const w = world();
  w.ctl.masterLookupFailures = 99;
  const { status } = await access(w, 'u-93', 'attempt-0006-activate', { journey: true, activation_attempted: true });
  assert.equal(status, 503);
  const row = byRef(w, 'attempt-0006-activate');
  assert.equal(row.classification, 'FIRST_ADMIN_ACTIVATION_INCOMPLETE'); assert.equal(row.activation_attempted, true);
  assert.equal(row.reason, 'RS_APPROVAL_VERIFICATION_UNAVAILABLE');
  assert.equal(w.row('AccountMembership', 'm-u-93').status, 'pending');
  assert.equal(w.row('Account', 'acct-93').status, 'inactive');
});

// ---- 6 & 7. Application startup failure and timeout ------------------------------------------------

test('6. authenticated and verified, then the page fails to start: reported once as a startup failure', async () => {
  reset();
  const w = world();
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    browserOn(w, 'u-other');
    client.beginAccessJourney({ attemptRef: 'attempt-0007-crash', hasToken: true });
    client.journeyStage('session_established'); client.journeyStage('access_context_resolved');
    client.journeyLanded(); client.noteRenderFailure();
    mock.timers.tick(client.SETTLE_MS); await settle(); await settle();
  } finally { mock.timers.reset(); }
  const row = byRef(w, 'attempt-0007-crash');
  assert.equal(row.classification, 'APPLICATION_STARTUP_FAILURE'); assert.equal(row.failure_kind, 'system_fault');
  assert.equal(row.failed_stage, 'landing'); assert.equal(row.reason, 'RENDER_FAILED');
  assert.ok(row.incident_reference); assert.equal(w.journeys().filter((j) => j.status === 'succeeded').length, 0);
  assert.equal(client.beginAccessJourney({ attemptRef: 'attempt-0008-retry', hasToken: true }) !== null, true, 'a retry after a failure is tracked');
});

test('7. startup that never completes is reported as a timeout at the stage it stopped', async () => {
  reset();
  const w = world();
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    browserOn(w, 'u-other');
    client.beginAccessJourney({ attemptRef: 'attempt-0009-hang', hasToken: true });
    client.journeyStage('session_established');
    mock.timers.tick(client.STARTUP_TIMEOUT_MS); await settle(); await settle();
    const a = byRef(w, 'attempt-0009-hang');
    assert.equal(a.classification, 'NAVIGATION_TIMEOUT'); assert.equal(a.failed_stage, 'application_startup'); assert.equal(a.reason, 'STARTUP_TIMEOUT');
    assert.equal(a.failure_kind, 'system_fault'); assert.ok(a.incident_reference);

    client.beginAccessJourney({ attemptRef: 'attempt-0010-slow', hasToken: true });
    client.journeyStage('access_context_resolved');
    mock.timers.tick(client.STARTUP_TIMEOUT_MS); await settle(); await settle();
    const b = byRef(w, 'attempt-0010-slow');
    assert.equal(b.failed_stage, 'landing'); assert.equal(b.reason, 'LANDING_TIMEOUT');

    // It finally arrives: the timeout evidence is kept and marked recovered as a late arrival.
    client.journeyLanded(); mock.timers.tick(client.SETTLE_MS); await settle(); await settle();
  } finally { mock.timers.reset(); }
  const late = byRef(w, 'attempt-0010-slow');
  assert.equal(late.status, 'failed'); assert.equal(late.recovered, true); assert.ok(late.late_arrival_ms >= 0);
});

test('7b. a background tab is not reported as a timeout', async () => {
  reset();
  const w = world();
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    browserOn(w, 'u-other');
    client.beginAccessJourney({ attemptRef: 'attempt-0011-hidden', hasToken: true });
    globalThis.document.visibilityState = 'hidden';
    mock.timers.tick(client.STARTUP_TIMEOUT_MS); await settle();
  } finally { globalThis.document.visibilityState = 'visible'; mock.timers.reset(); }
  assert.equal(w.journeys().length, 0);
});

// ---- 8. Repeated failures are grouped, and every attempt keeps its evidence ------------------------

test('8. repeated failures for one user share one incident while each attempt keeps its own record', async () => {
  reset();
  const w = world();
  w.ctl.masterLookupFailures = 99;
  const first = await access(w, 'u-rs1', 'attempt-0012-a');
  const second = await access(w, 'u-rs1', 'attempt-0013-b');
  const third = await access(w, 'u-rs1', 'attempt-0014-c');
  assert.equal(new Set([first, second, third].map((r) => r.body.incident_reference)).size, 1);
  const rows = w.journeys().filter((j) => j.user_id === 'u-rs1');
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map((r) => r.attempt_number).sort(), [1, 2, 3]);
  assert.equal(incidents(w.entities).length, 1);
  const summary = await journeyLib.summariseJourneys(w.client);
  const group = summary.groups.find((g) => g.user_id === 'u-rs1');
  assert.equal(group.attempts, 3); assert.equal(group.outstanding, 3); assert.equal(group.entries.length, 3);
  assert.equal(summary.totals.system_faults, 3); assert.equal(summary.totals.outstanding, 3);
  assert.equal(group.first_at <= group.last_at, true);
});

test('8b. two browser-reported failures for one user group under one incident with two occurrences', async () => {
  reset();
  const w = world();
  for (const ref of ['attempt-0015-a', 'attempt-0016-b']) {
    await report(w, 'u-other', { action: 'fail', attempt_ref: ref, classification: 'NAVIGATION_TIMEOUT', stage: 'application_startup', reason: 'STARTUP_TIMEOUT' });
  }
  assert.equal(incidents(w.entities).length, 1);
  assert.equal(incidents(w.entities)[0].occurrence_count, 2);
  assert.equal(occurrences(w.entities).length, 2);
});

// ---- 9. Successful retry recorded as recovery ------------------------------------------------------

test('9. a successful entry marks earlier failures recovered without deleting their evidence', async () => {
  reset();
  const w = world();
  w.ctl.masterLookupFailures = 99;
  const failed = await access(w, 'u-rs1', 'attempt-0017-down');
  const before = JSON.parse(JSON.stringify(byRef(w, 'attempt-0017-down')));
  w.ctl.masterLookupFailures = 0;
  w.put('User', { ...w.row('User', 'u-rs1') });
  const ok = await report(w, 'u-rs1', { action: 'arrived', attempt_ref: 'attempt-0018-retry', landing_path: '/Projects', duration_ms: 1200, stages: [{ stage: 'landing_rendered', outcome: 'ok', ms: 1100 }] });
  assert.equal(ok.body.recorded, true); assert.equal(ok.body.recovered, 1);
  const old = byRef(w, 'attempt-0017-down');
  assert.equal(old.recovered, true); assert.equal(old.recovered_by_attempt_ref, 'attempt-0018-retry');
  for (const key of ['status', 'classification', 'reason', 'http_status', 'incident_reference', 'started_at', 'stages']) assert.deepEqual(old[key], before[key], `${key} evidence is preserved`);
  const success = byRef(w, 'attempt-0018-retry');
  assert.equal(success.classification, 'RECOVERED_AFTER_RETRY'); assert.equal(success.recovered_prior_failures, 1);
  const group = incidents(w.entities).find((i) => i.incident_reference === failed.body.incident_reference);
  assert.equal(group.recovery_successful, true); assert.equal(group.incident_status, 'open', 'the incident is not closed automatically');
  const summary = await journeyLib.summariseJourneys(w.client);
  assert.equal(summary.totals.recovered, 1); assert.equal(summary.totals.outstanding, 0);
  // Reporting the same arrival again changes nothing.
  assert.equal((await report(w, 'u-rs1', { action: 'arrived', attempt_ref: 'attempt-0018-retry' })).body.duplicate, true);
});

test('9b. one user recovering does not mark another user\'s failure under the same incident as recovered', async () => {
  reset();
  const w = world();
  for (const [uid, ref] of [['u-other', 'attempt-0019-x'], ['u-susp', 'attempt-0020-y']]) {
    await report(w, uid, { action: 'fail', attempt_ref: ref, classification: 'NAVIGATION_TIMEOUT', stage: 'application_startup', reason: 'STARTUP_TIMEOUT' });
  }
  assert.equal(incidents(w.entities).length, 1);
  await report(w, 'u-other', { action: 'arrived', attempt_ref: 'attempt-0021-x2' });
  assert.notEqual(incidents(w.entities)[0].recovery_successful, true, 'u-susp has still not entered');
  await report(w, 'u-susp', { action: 'arrived', attempt_ref: 'attempt-0022-y2' });
  assert.equal(incidents(w.entities)[0].recovery_successful, true);
});

// ---- 10. Genuine restrictions are distinguished from system faults ---------------------------------

test('10. a suspended account is an expected rejection: recorded, never an incident or alert', async () => {
  reset();
  const w = world();
  const { status, body } = await access(w, 'u-susp', 'attempt-0023-susp');
  assert.ok([403, 423].includes(status)); assert.equal(body.allowed, false);
  const row = byRef(w, 'attempt-0023-susp');
  assert.equal(row.status, 'rejected'); assert.equal(row.failure_kind, 'expected_rejection'); assert.equal(row.classification, 'ACCESS_RESTRICTED');
  assert.equal(incidents(w.entities).length, 0); assert.equal(w.emails.length, 0);
  assert.equal(body.incident_reference ?? null, null, 'the dealer is shown the attempt reference instead');
  const summary = await journeyLib.summariseJourneys(w.client);
  assert.equal(summary.totals.expected_rejections, 1); assert.equal(summary.totals.system_faults, 0); assert.equal(summary.totals.outstanding, 0);
});

test('10b. confirmed approval denial is commercial; unavailable verification is a system fault', () => {
  assert.equal(classifyAccessOutcome({ reason: 'RS_APPROVAL_SUSPENDED' }).kind, 'commercial_access_failure');
  assert.equal(classifyAccessOutcome({ reason: 'RS_APPROVAL_AWAITING' }).classification, 'APPROVAL_DENIED');
  assert.equal(classifyAccessOutcome({ reason: 'RS_APPROVAL_VERIFICATION_UNAVAILABLE' }).kind, 'system_fault');
  assert.equal(classifyAccessOutcome({ reason: 'ACCOUNT_EXPIRED' }).kind, 'expected_rejection');
  assert.equal(classifyAccessOutcome({ reason: 'SOMETHING_NEW' }).kind, 'system_fault', 'an unknown denial fails loud, never silent');
});

test('10c. the browser can report only fixed classifications; a caller cannot invent one', async () => {
  reset();
  const w = world();
  const res = await report(w, 'u-other', { action: 'fail', attempt_ref: 'attempt-0024-bad', classification: 'EXPECTED_NOTHING', reason: 'X' });
  assert.equal(res.body.recorded, false); assert.equal(w.journeys().length, 0);
  assert.equal((await report(w, 'u-other', { action: 'arrived', attempt_ref: 'x' })).body.recorded, false, 'malformed reference refused');
});

// ---- 11. Diagnostic failure never interferes with legitimate access -------------------------------

test('11. a failing diagnostic store changes no access decision and never throws', async () => {
  reset();
  const w = world();
  const clean = await access(w, 'u-other', 'attempt-0025-clean');
  const denyClean = await access(world(), 'u-nolink', 'attempt-0026-clean');
  const broken = world();
  for (const name of ['AccessJourney', 'SystemHealthIncident', 'IncidentOccurrence']) {
    for (const op of ['create', 'update', 'updateMany', 'filter']) {
      const original = broken.entities[name][op];
      broken.entities[name][op] = async (...args) => { if (name === 'SystemHealthIncident' && op === 'filter') throw httpError(500); if (name !== 'SystemHealthIncident') throw httpError(500); return original(...args); };
    }
  }
  const allowed = await access(broken, 'u-other', 'attempt-0027-allowed');
  assert.equal(allowed.status, 200); assert.equal(allowed.body.allowed, true); assert.equal(allowed.body.user.id, clean.body.user.id);
  const denied = await access(broken, 'u-nolink', 'attempt-0028-denied');
  assert.equal(denied.status, denyClean.status); assert.equal(denied.body.reason, denyClean.body.reason);
  const arrival = await report(broken, 'u-other', { action: 'arrived', attempt_ref: 'attempt-0029-arrive' });
  assert.equal(arrival.status, 200); assert.equal(arrival.body.recorded, false);
  const failure = await report(broken, 'u-other', { action: 'fail', attempt_ref: 'attempt-0030-fail', classification: 'NAVIGATION_TIMEOUT', stage: 'landing' });
  assert.equal(failure.status, 200); assert.equal(failure.body.recorded, false);
});

test('11b. the browser monitor never throws or blocks when its report cannot be sent; it queues it for the next entry', async () => {
  reset();
  const w = world();
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    globalThis.__invoke = async () => { throw httpError(0); };
    client.beginAccessJourney({ attemptRef: 'attempt-0031-offline', hasToken: true });
    client.journeyFailed({ classification: 'AUTH_PROVIDER_FAILURE', stage: 'authenticated_session', reason: 'SESSION_CHECK_FAILED' });
    await settle();
    assert.equal(JSON.parse(tabStorage.get('sp_access_journey_pending_v1')).length, 1);
    browserOn(w, 'u-other');
    client.beginAccessJourney({ attemptRef: 'attempt-0032-online', hasToken: true });
    client.journeyLanded(); mock.timers.tick(client.SETTLE_MS); await settle(); await settle(); await settle(); await settle();
  } finally { mock.timers.reset(); }
  assert.ok(byRef(w, 'attempt-0031-offline'), 'the queued failure was delivered with the next entry');
  assert.equal(byRef(w, 'attempt-0031-offline').recovered, true);
});

// ---- Efficiency and abuse protection ----------------------------------------------------------------

test('routine session revalidation (no journey flag) adds no System Health writes, even on a denial', async () => {
  reset();
  const w = world();
  await access(w, 'u-other', 'refresh-0001-aaaa', {});
  await access(w, 'u-susp', 'refresh-0002-bbbb', {});
  assert.equal(journeyCalls(w), 0);
});

test('a repeating caller is bounded: at most 20 attempt records per user per 10 minutes', async () => {
  reset();
  const w = world();
  for (let i = 0; i < 30; i += 1) {
    await report(w, 'u-other', { action: 'fail', attempt_ref: `flood-${String(i).padStart(4, '0')}-x`, classification: 'ACCESS_RESTRICTED', reason: 'ACCOUNT_SUSPENDED' });
  }
  assert.equal(w.journeys().length, 20);
});

test('an unverified session is never attributed to an account or named', async () => {
  reset();
  const w = world();
  w.put('User', { id: 'u-unv', email: 'claim@elsewhere.test', full_name: 'Someone Else', role: 'user', is_verified: false, account_id: 'a1b2c3d4e5f60718293a4b5c' });
  await report(w, 'u-unv', { action: 'fail', attempt_ref: 'attempt-0033-unver', classification: 'ACCESS_RESTRICTED', reason: 'EMAIL_NOT_VERIFIED' });
  const row = byRef(w, 'attempt-0033-unver');
  assert.equal(row.identity_verified, false); assert.equal(row.account_id, null); assert.equal(row.user_name, null);
  assert.ok(!/claim@elsewhere/.test(JSON.stringify(row)));
});

// ---- Base44 sign-in event, and sign-ins that never reach Sound Proof --------------------------------

test('platform sign-in event endpoint is administrator-only and stores no email', async () => {
  reset();
  const w = world();
  globalThis.__healthClient = w.client;
  const call = async (userId, payload) => {
    w.client.auth.me = async () => w.row('User', userId);
    const res = await recordPlatformAuthEvent(new Request('https://x.invalid', { method: 'POST', body: JSON.stringify(payload) }));
    return { status: res.status, body: await res.json() };
  };
  const event = { user_id: 'u1aaaaaaaaaaaaaaaaaaaaaa', auth_method: 'app_sso', occurred_at: '2026-12-14T10:00:00.000Z', email: 'leak@example.test' };
  assert.equal((await call('u-other', event)).status, 403);
  assert.equal(w.journeys().length, 0);
  assert.equal((await call('u-admin', event)).body.recorded, true);
  assert.equal((await call('u-admin', event)).body.duplicate, true);
  assert.equal(w.journeys().length, 1);
  assert.ok(!/leak@example/.test(JSON.stringify(w.journeys())));
});

test('a sign-in with no Sound Proof entry is identified; a repeat for the same user raises one incident', async () => {
  reset();
  const w = world();
  const now = Date.parse('2026-12-14T12:00:00.000Z');
  const ev = (id, at) => journeyLib.recordPlatformAuthEvent(w.client, { userId: id, authMethod: 'app_sso', occurredAt: at, now });
  await ev('ufinealeeeeeeeeeeeeeeee', '2026-12-14T11:50:00.000Z');
  await w.entities.AccessJourney.create({ attempt_ref: 'attempt-0034-seen', source: 'client_journey', user_id: 'ufinealeeeeeeeeeeeeeeee', started_at: '2026-12-14T11:50:20.000Z', status: 'succeeded' });
  await ev('ulostbbbbbbbbbbbbbbbbbb', '2026-12-14T11:40:00.000Z');
  await ev('ulostbbbbbbbbbbbbbbbbbb', '2026-12-14T11:45:00.000Z');
  await ev('urecentccccccccccccccccc', '2026-12-14T11:59:00.000Z');
  const result = await journeyLib.reconcilePlatformAuthEvents(w.client, { now });
  assert.deepEqual({ matched: result.matched, unobserved: result.unobserved, incidents: result.incidents }, { matched: 1, unobserved: 2, incidents: 1 });
  const lost = w.journeys().filter((j) => j.user_id === 'ulostbbbbbbbbbbbbbbbbbb');
  assert.ok(lost.every((j) => j.status === 'unobserved' && j.classification === 'ENTRY_NOT_OBSERVED'));
  assert.equal(w.journeys().find((j) => j.user_id === 'urecentccccccccccccccccc').status, 'authenticated', 'inside the grace period nothing is concluded');
  const summary = await journeyLib.summariseJourneys(w.client, { now });
  assert.equal(summary.totals.authenticated_not_observed, 2); assert.equal(summary.totals.platform_authentications, 4);
});

// ---- Incomplete journeys are detected by the real System Health watchdog ----------------------------

test('the System Health watchdog detects a Base44 sign-in that never reached Sound Proof', async () => {
  reset();
  const watchdog = (await import('../base44/functions/runSystemHealthWatchdog/entry.ts')).default;
  const w = createHealthClient(['AccessJourney', 'MonitoredOperation', 'User']);
  w.entities.User.rows.set('u-admin', { id: 'u-admin', role: 'admin', is_verified: true });
  w.entities.User.rows.set('u-user', { id: 'u-user', role: 'user', is_verified: true });
  const ago = (min) => new Date(Date.now() - min * 60_000).toISOString();
  await journeyLib.recordPlatformAuthEvent(w.client, { userId: 'ustuckaaaaaaaaaaaaaaaaaa', authMethod: 'app_sso', occurredAt: ago(10) });
  await journeyLib.recordPlatformAuthEvent(w.client, { userId: 'uokbbbbbbbbbbbbbbbbbbbbb', authMethod: 'app_sso', occurredAt: ago(10) });
  await w.entities.AccessJourney.create({ attempt_ref: 'attempt-0040-seen', source: 'client_journey', user_id: 'uokbbbbbbbbbbbbbbbbbbbbb', started_at: ago(9), status: 'succeeded' });
  const call = async (userId) => {
    w.client.auth.me = async () => w.entities.User.rows.get(userId);
    globalThis.__healthClient = w.client;
    const res = await watchdog(new Request('https://x.invalid', { method: 'POST', body: '{}' }));
    return { status: res.status, body: await res.json() };
  };
  assert.equal((await call('u-user')).status, 403, 'the watchdog stays administrator-only');
  const { status, body } = await call('u-admin');
  assert.equal(status, 200);
  assert.deepEqual({ matched: body.sign_ins.matched, unobserved: body.sign_ins.unobserved }, { matched: 1, unobserved: 1 });
  assert.equal([...w.entities.AccessJourney.rows.values()].find((r) => r.user_id === 'ustuckaaaaaaaaaaaaaaaaaa').status, 'unobserved');
  // A second pass concludes nothing further and writes nothing: settled events are not revisited.
  const writes = () => w.calls.filter((c) => /^AccessJourney\.(create|update|updateMany)$/.test(c)).length;
  const before = writes();
  const again = await call('u-admin');
  assert.equal(writes(), before); assert.equal(again.body.sign_ins.checked, 0);
});
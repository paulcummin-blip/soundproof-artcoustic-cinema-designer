// ACCESS — Richer Sounds activation reliability. Isolated, in-memory fixtures only: no
// Production record, no real invitation and no real email is touched.
// Run: node --test test/rs-activation-reliability.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { transformSync } from 'esbuild';

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('npm:@base44/sdk')) return {
      url: 'data:text/javascript,export const createClientFromRequest=()=>globalThis.__healthClient',
      shortCircuit: true,
    };
    if (specifier === 'base44:runtime') return {
      url: 'data:text/javascript,export const waitUntil=(p)=>{(globalThis.__deferred||=[]).push(Promise.resolve(p).catch(()=>{}));};export const secrets={get:()=>null}',
      shortCircuit: true,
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

const { resolveAccountAccess, resolveRsAccessDenial } = await import('../base44/shared/accountAccessAuthority.js');
const { recordAccessDenialDiagnostic, resetAccessDenialDedupe } = await import('../base44/shared/systemHealth/authIncident.js');
const { resolveRicherSoundsMasterAccount } = await import('../base44/shared/richerSoundsAdminAuthority.js');
const getAccountAccessContext = (await import('../base44/functions/getAccountAccessContext/entry.ts')).default;
const { isTransientAuthFailure, isUnexpectedAuthFailure, retryAuthRequest } = await import('../src/lib/authRecovery.js');
const copy = await import('../src/lib/accessDenialCopy.js');
const { createHealthClient, incidents, occurrences } = await import('./fixtures/healthStore.mjs');

const PORTAL = 'ARTCOUSTIC_PARTNER_PORTAL';
const httpError = (status) => Object.assign(new Error(`Request failed with status code ${status}`), { response: { status } });

// A world with a master account (Custom Install - 93), an ordinary Richer Sounds store and an
// ordinary non-RS dealer. Every table rejects the object form of filter(), exactly as the older
// SDK bundled with the access functions does (HTTP 400), so the fixture reproduces the
// Production failure mode rather than hiding it.
function world({ rsStatus = 'approved', rsEligible = true, claimOn = 'store' } = {}) {
  const env = createHealthClient(['User', 'AccountMembership', 'ExternalAccountLink', 'AccountUserAudit']);
  const { entities } = env;
  const ctl = { masterLookupFailures: 0, failureStatus: 503, masterLookups: 0 };
  for (const [name, table] of Object.entries(entities)) {
    const original = table.filter.bind(table);
    table.filter = async (query, a, ...rest) => {
      if (a && typeof a === 'object') throw httpError(400);
      if (name === 'ExternalAccountLink' && query?.account_id?.$in) {
        ctl.masterLookups += 1;
        if (ctl.masterLookupFailures > 0) { ctl.masterLookupFailures -= 1; throw httpError(ctl.failureStatus); }
      }
      return original(query, a, ...rest);
    };
  }
  const put = (name, row) => entities[name].rows.set(row.id, { created_date: '2026-11-24T10:00:00.000Z', ...row });

  put('Account', { id: 'acct-93', name: 'Custom Install - 93', dealer_group: 'RICHER_SOUNDS', status: 'inactive', soundproof_eligible: true });
  put('ExternalAccountLink', { id: 'link-93', account_id: 'acct-93', source_system: PORTAL, external_account_number: '93', portal_dealer_account_id: 'pda-93', partner_user_id: 'pu-93', active: true });
  put('Account', { id: 'acct-rs1', name: 'Richer Sounds Store', dealer_group: 'RICHER_SOUNDS', status: 'inactive', soundproof_eligible: rsEligible, rs_approval_status: rsStatus });
  put('ExternalAccountLink', { id: 'link-rs1', account_id: 'acct-rs1', source_system: PORTAL, external_account_number: '101', portal_dealer_account_id: 'pda-101', partner_user_id: 'pu-101', active: true });
  put('Account', { id: 'acct-other', name: 'Other Dealer', dealer_group: 'OTHER_DEALER', status: 'active', soundproof_eligible: true });

  const claim = (accountId, userId, email, jti) => {
    put('User', { id: userId, email, role: 'user', is_verified: true });
    put('AccountMembership', {
      id: `m-${userId}`, account_id: accountId, email, membership_role: 'dealer_admin', access_level: 'FULL_ACCESS',
      is_account_admin: true, status: 'pending', portal_activation_request_id: jti,
    });
    put('AccountUserAudit', {
      id: `a-${userId}`, account_id: accountId, actor_user_id: 'portal', action: 'PORTAL_ACTIVATION_REQUESTED', target_email: email,
      occurred_at: '2026-11-24T10:00:00.000Z',
      details: { portal_activation_request_id: jti, purpose: 'activate', admin_email: email, phase: 'completed' },
    });
  };
  claim('acct-93', 'u-93', 'dean@example.test', 'pu-93:nonce-1');
  claim('acct-rs1', 'u-rs1', 'manager@example.test', 'pu-101:nonce-1');

  put('User', { id: 'u-other', email: 'member@other.test', role: 'user', is_verified: true, account_id: 'acct-other', soundproof_access_enabled: true });
  put('AccountMembership', { id: 'm-other', account_id: 'acct-other', user_id: 'u-other', email: 'member@other.test', membership_role: 'full_access', access_level: 'FULL_ACCESS', status: 'active' });
  return { ...env, ctl, put, rows: (n) => [...entities[n].rows.values()], row: (n, id) => entities[n].rows.get(id) };
}

const resolve = (w, userId) => resolveAccountAccess(w.client, { id: userId });
const termAudits = (w, accountId) => w.rows('AccountUserAudit').filter((a) => a.account_id === accountId && a.action === 'SOUNDPROOF_TERM_STARTED');

test('harness fidelity: the older-SDK object form of filter() is rejected with HTTP 400', async () => {
  const w = world();
  await assert.rejects(() => w.entities.Account.filter({}, { sort: 'name', limit: 5 }), (e) => e.response.status === 400);
});

test('master lookup works under the older SDK (positional reads only)', async () => {
  const w = world();
  const master = await resolveRicherSoundsMasterAccount(w.client.asServiceRole);
  assert.equal(master?.accountId, 'acct-93');
});

test('valid pending Portal first-admin claim (Custom Install - 93): account activates and membership binds exactly once', async () => {
  const w = world();
  const ctx = await resolve(w, 'u-93');
  assert.equal(ctx.allowed, true);
  const account = w.row('Account', 'acct-93');
  assert.equal(account.status, 'active');
  assert.ok(account.first_activated_at && account.soundproof_access_expires_at);
  const seat = w.row('AccountMembership', 'm-u-93');
  assert.equal(seat.status, 'active');
  assert.equal(seat.user_id, 'u-93');
  assert.ok(seat.accepted_at);
  assert.equal(termAudits(w, 'acct-93').length, 1);
  assert.equal(w.rows('AccountMembership').filter((m) => m.account_id === 'acct-93').length, 1);
});

test('valid first-admin claim on an approved ordinary Richer Sounds store activates once', async () => {
  const w = world({ rsStatus: 'approved' });
  const ctx = await resolve(w, 'u-rs1');
  assert.equal(ctx.allowed, true);
  assert.equal(w.row('Account', 'acct-rs1').status, 'active');
  assert.equal(termAudits(w, 'acct-rs1').length, 1);
});

test('temporary master lookup failure: access stays protected and nothing is activated or bound', async () => {
  const w = world();
  w.ctl.masterLookupFailures = 99; w.ctl.failureStatus = 503;
  const before = JSON.stringify([w.row('Account', 'acct-93'), w.row('AccountMembership', 'm-u-93'), w.row('User', 'u-93')]);
  const ctx = await resolve(w, 'u-93');
  assert.equal(ctx.allowed, false);
  assert.equal(ctx.reason, 'RS_APPROVAL_VERIFICATION_UNAVAILABLE');
  assert.equal(ctx.retryable, true);
  assert.equal(ctx.diagnostic.rs.outcome, 'unavailable');
  assert.equal(ctx.diagnostic.rs.error_status, 503);
  assert.equal(ctx.diagnostic.rs.attempts, 2);        // one bounded retry, no more
  assert.equal(w.ctl.masterLookups, 2);
  // Account and membership untouched apart from the lock being released: compare the business fields.
  const strip = (r) => { const { updated_date, creation_lock_holder, creation_lock_held_at, ...rest } = r; return rest; };
  const after = [w.row('Account', 'acct-93'), w.row('AccountMembership', 'm-u-93'), w.row('User', 'u-93')];
  assert.deepEqual(after.map(strip), JSON.parse(before).map(strip));
  assert.equal(termAudits(w, 'acct-93').length, 0);
});

test('rate limit and deterministic failures are not retried (no extra pressure)', async () => {
  for (const status of [429, 400, 403]) {
    const w = world();
    w.ctl.masterLookupFailures = 99; w.ctl.failureStatus = status;
    const ctx = await resolve(w, 'u-93');
    assert.equal(ctx.reason, 'RS_APPROVAL_VERIFICATION_UNAVAILABLE');
    assert.equal(w.ctl.masterLookups, 1, `status ${status} must not be retried`);
    assert.equal(ctx.diagnostic.rs.attempts, 1);
  }
});

test('a transient failure that clears on the single bounded retry completes the claim in the same request', async () => {
  const w = world();
  w.ctl.masterLookupFailures = 1; w.ctl.failureStatus = 503;
  const ctx = await resolve(w, 'u-93');
  assert.equal(ctx.allowed, true);
  assert.equal(w.ctl.masterLookups, 2);
  assert.equal(termAudits(w, 'acct-93').length, 1);
});

test('verification recovery: the same legitimate claim completes on the next attempt, same session', async () => {
  const w = world();
  w.ctl.masterLookupFailures = 99;
  assert.equal((await resolve(w, 'u-93')).reason, 'RS_APPROVAL_VERIFICATION_UNAVAILABLE');
  assert.equal(w.row('Account', 'acct-93').status, 'inactive');
  w.ctl.masterLookupFailures = 0; // service recovers; the dealer presses "Try again"
  const ctx = await resolve(w, 'u-93');
  assert.equal(ctx.allowed, true);
  assert.equal(w.row('Account', 'acct-93').status, 'active');
  assert.equal(w.row('AccountMembership', 'm-u-93').user_id, 'u-93');
  assert.equal(termAudits(w, 'acct-93').length, 1);
});

test('repeated activation attempt: no duplicate membership and no term reset', async () => {
  const w = world();
  await resolve(w, 'u-93');
  const first = w.row('Account', 'acct-93');
  const { first_activated_at, soundproof_access_expires_at } = first;
  await new Promise((r) => setTimeout(r, 15));
  for (let i = 0; i < 3; i += 1) assert.equal((await resolve(w, 'u-93')).allowed, true);
  const again = w.row('Account', 'acct-93');
  assert.equal(again.first_activated_at, first_activated_at);
  assert.equal(again.soundproof_access_expires_at, soundproof_access_expires_at);
  assert.equal(termAudits(w, 'acct-93').length, 1);
  assert.equal(w.rows('AccountMembership').filter((m) => m.account_id === 'acct-93').length, 1);
});

test('ordinary RS account awaiting approval (including a missing field) is denied and not activated', async () => {
  for (const status of ['awaiting_approval', null]) { // null = field never set, as on the 52 ordinary accounts
    const w = world({ rsStatus: status });
    const ctx = await resolve(w, 'u-rs1');
    assert.equal(ctx.allowed, false);
    assert.equal(ctx.reason, 'RS_APPROVAL_AWAITING');
    assert.equal(ctx.retryable, false);
    assert.equal(w.row('Account', 'acct-rs1').status, 'inactive');
    assert.equal(w.row('AccountMembership', 'm-u-rs1').status, 'pending');
  }
});

test('suspended RS approval is denied; unapproved Sound Proof eligibility is denied', async () => {
  const suspended = world({ rsStatus: 'suspended' });
  assert.equal((await resolve(suspended, 'u-rs1')).reason, 'RS_APPROVAL_SUSPENDED');
  const unapproved = world({ rsEligible: false });
  assert.equal((await resolve(unapproved, 'u-rs1')).reason, 'SOUNDPROOF_NOT_APPROVED');
  for (const w of [suspended, unapproved]) assert.equal(w.row('Account', 'acct-rs1').status, 'inactive');
});

test('Custom Install - 93 keeps its exemption from RS approval (no rs_approval_status needed)', async () => {
  const w = world();
  assert.equal(w.row('Account', 'acct-93').rs_approval_status, undefined);
  assert.equal((await resolve(w, 'u-93')).allowed, true);
});

test('a genuine denial is never reported as a verification outage, and an outage never as a denial', async () => {
  const w = world({ rsStatus: 'suspended' });
  const denied = await resolveRsAccessDenial(w.client.asServiceRole, w.row('Account', 'acct-rs1'));
  assert.equal(denied, 'RS_APPROVAL_SUSPENDED');
  w.ctl.masterLookupFailures = 99;
  const outage = await resolveRsAccessDenial(w.client.asServiceRole, w.row('Account', 'acct-rs1'));
  assert.equal(outage, 'RS_APPROVAL_VERIFICATION_UNAVAILABLE');
});

test('incorrect or unauthorised identity is denied', async () => {
  const w = world();
  w.put('User', { id: 'u-stranger', email: 'stranger@nowhere.test', role: 'user', is_verified: true });
  assert.equal((await resolve(w, 'u-stranger')).allowed, false);
  assert.equal(w.row('Account', 'acct-93').status, 'inactive');
  w.put('User', { id: 'u-unverified', email: 'dean@example.test', role: 'user', is_verified: false });
  assert.equal((await resolve(w, 'u-unverified')).reason, 'EMAIL_NOT_VERIFIED');
  assert.equal(w.row('AccountMembership', 'm-u-93').status, 'pending');
  // A different verified user cannot take another user's bound seat.
  await resolve(w, 'u-93');
  w.put('User', { id: 'u-impostor', email: 'dean@example.test', role: 'user', is_verified: true });
  assert.equal((await resolve(w, 'u-impostor')).allowed, false);
});

test('existing approved non-RS dealer is unaffected and triggers no Richer Sounds lookup', async () => {
  const w = world();
  const ctx = await resolve(w, 'u-other');
  assert.equal(ctx.allowed, true);
  assert.equal(w.ctl.masterLookups, 0);
  w.ctl.masterLookupFailures = 99;
  assert.equal((await resolve(w, 'u-other')).allowed, true);
});

test('successful activation then cold reopen: correct account, permissions and active term persist', async () => {
  const w = world();
  await resolve(w, 'u-93');
  const stored = { account: { ...w.row('Account', 'acct-93') }, user: { ...w.row('User', 'u-93') } };
  // Cold reopen: a brand-new session object, nothing carried over except the stored records.
  const cold = await resolveAccountAccess(w.client, { id: 'u-93', email: 'dean@example.test' });
  assert.equal(cold.allowed, true);
  assert.equal(cold.account.id, 'acct-93');
  assert.equal(cold.account.status, 'active');
  assert.equal(cold.isAccountAdmin, true);
  assert.equal(cold.capabilities.manageUsers, true);
  assert.equal(cold.capabilities.richerSoundsAdmin, true);
  assert.equal(w.row('Account', 'acct-93').soundproof_access_expires_at, stored.account.soundproof_access_expires_at);
  assert.ok(Date.parse(stored.account.soundproof_access_expires_at) > Date.now() + 80 * 86400000);
  assert.equal(w.row('User', 'u-93').soundproof_access_enabled, true);
  assert.equal(w.row('User', 'u-93').account_id, 'acct-93');
});

test('one master lookup per resolution, including the claim path (request efficiency)', async () => {
  const w = world();
  await resolve(w, 'u-93');
  assert.equal(w.ctl.masterLookups, 1, 'pre-claim and post-claim approval checks share one lookup');
});

// ---- Support reference traceability -------------------------------------------------------

async function callEntry(w, userId, correlation = 'corr-abcdef12') {
  w.client.auth.me = async () => w.row('User', userId);
  globalThis.__healthClient = w.client;
  const res = await getAccountAccessContext(new Request('https://x.invalid', { method: 'POST', body: JSON.stringify({ correlation_id: correlation }) }));
  return { status: res.status, body: await res.json() };
}

test('displayed support reference is a stored, retrievable diagnostic with the required evidence', async () => {
  resetAccessDenialDedupe();
  const w = world();
  w.ctl.masterLookupFailures = 99;
  const { status, body } = await callEntry(w, 'u-93', 'corr-trace-0001');
  assert.equal(status, 503);
  assert.equal(body.allowed, false);
  assert.equal(body.reason, 'RS_APPROVAL_VERIFICATION_UNAVAILABLE');
  assert.equal(body.retryable, true);
  assert.equal(body.diagnostic, undefined, 'diagnostic detail is never sent to the browser');
  assert.match(body.incident_reference, /^INC-\d{6}-[A-Z0-9]{6}$/);
  const group = incidents(w.entities).find((i) => i.incident_reference === body.incident_reference);
  assert.ok(group, 'the reference names a stored incident');
  assert.equal(group.severity, 'high');
  const occ = occurrences(w.entities).find((o) => o.incident_reference === body.incident_reference);
  assert.ok(occ);
  assert.equal(occ.account_id, 'acct-93');
  for (const needle of ['Authenticated user: u-93', 'Intended account: acct-93', 'Intended membership: m-u-93',
    'Stage: rs_approval_verification', 'Verification outcome: unavailable', 'Classification: master_lookup_failed',
    'Upstream status: 503', 'Correlation: corr-trace-0001']) {
    assert.ok(occ.diagnostic_summary.includes(needle), `missing "${needle}" in ${occ.diagnostic_summary}`);
  }
  assert.ok(occ.timestamp);
  assert.ok(!/dean@example\.test/.test(JSON.stringify(occ)), 'no email address is recorded');
  assert.ok(!/token|password/i.test(occ.diagnostic_summary));
});

test('a confirmed denial also stores a diagnostic (medium severity, commercial access failure, no alert email)', async () => {
  resetAccessDenialDedupe();
  const w = world({ rsStatus: 'suspended' });
  const { status, body } = await callEntry(w, 'u-rs1', 'corr-trace-0002');
  assert.equal(status, 403);
  assert.equal(body.reason, 'RS_APPROVAL_SUSPENDED');
  assert.equal(body.retryable, false);
  const group = incidents(w.entities).find((i) => i.incident_reference === body.incident_reference);
  assert.equal(group.severity, 'medium');
  assert.equal(w.emails.length, 0);
});

test('repeated attempts reuse the reference: no duplicate incident and no extra diagnostic writes', async () => {
  resetAccessDenialDedupe();
  const w = world();
  w.ctl.masterLookupFailures = 99;
  const first = await callEntry(w, 'u-93', 'corr-rep-0001');
  const writes = () => w.calls.filter((c) => /^(IncidentOccurrence|SystemHealthIncident)\.(create|update|updateMany)$/.test(c)).length;
  const afterFirst = writes();
  const second = await callEntry(w, 'u-93', 'corr-rep-0002');
  const third = await callEntry(w, 'u-93', 'corr-rep-0003');
  assert.equal(second.body.incident_reference, first.body.incident_reference);
  assert.equal(third.body.incident_reference, first.body.incident_reference);
  assert.equal(writes(), afterFirst, 'repeat attempts within the window add no diagnostic writes');
  assert.equal(incidents(w.entities).length, 1);
});

test('diagnostic recording failure: access stays denied, no throw, no reference invented', async () => {
  resetAccessDenialDedupe();
  const w = world();
  w.ctl.masterLookupFailures = 99;
  w.entities.IncidentOccurrence.create = async () => { throw httpError(500); };
  w.entities.SystemHealthIncident.create = async () => { throw httpError(500); };
  const { status, body } = await callEntry(w, 'u-93', 'corr-fail-0001');
  assert.equal(status, 503);
  assert.equal(body.allowed, false);
  assert.equal(body.incident_reference, null);
  assert.equal(body.correlation_id, 'corr-fail-0001');
  assert.equal(w.row('Account', 'acct-93').status, 'inactive');
  assert.equal(await recordAccessDenialDiagnostic(w.client, { user: { id: 'u-93' }, context: { reason: 'X' }, stage: 's' }), null);
});

test('no authentication loop: a verification outage is not retried automatically by the client', async () => {
  const outage = { response: { status: 503, data: { reason: 'RS_APPROVAL_VERIFICATION_UNAVAILABLE', retryable: true } } };
  assert.equal(isTransientAuthFailure(outage), false);
  assert.equal(isUnexpectedAuthFailure(outage), true, 'the screen offers Try again');
  let calls = 0;
  await assert.rejects(() => retryAuthRequest(async () => { calls += 1; throw outage; }, { sleep: async () => {} }));
  assert.equal(calls, 1);
  // Other transient failures keep their existing bounded retry.
  calls = 0;
  await assert.rejects(() => retryAuthRequest(async () => { calls += 1; throw { response: { status: 503, data: {} } }; }, { sleep: async () => {} }));
  assert.equal(calls, 3);
});

test('dealer-facing wording: outage copy is shown only for an outage; confirmed reasons keep their own message', () => {
  assert.equal(copy.VERIFICATION_UNAVAILABLE_COPY.title, 'Account verification temporarily unavailable');
  assert.equal(copy.denialMessage('RS_APPROVAL_VERIFICATION_UNAVAILABLE'),
    'We have identified your sign-in but could not complete your account verification. Please try again.');
  assert.ok(!/not linked|inactive|unapproved/i.test(copy.denialMessage('RS_APPROVAL_VERIFICATION_UNAVAILABLE')));
  assert.match(copy.denialMessage('RS_APPROVAL_AWAITING'), /awaiting internal approval/);
  assert.match(copy.denialMessage('SOMETHING_NEW'), /support reference/);
  assert.equal(copy.supportReference({ incident_reference: 'INC-1', correlation_id: 'c' }, 'f'), 'INC-1');
  assert.equal(copy.supportReference({ correlation_id: 'c' }, 'f'), 'c');
});
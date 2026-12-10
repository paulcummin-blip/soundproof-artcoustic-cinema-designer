import assert from 'node:assert/strict';
import { notifyProjectShared, NOTIFY_RECIPIENT, APP_LINK } from '../base44/shared/shareNotification/notifyProjectShared.js';
import { sendPushover } from '../base44/shared/shareNotification/pushover.js';
import { handlePilot } from '../base44/functions/projectSharePilot/handler.js';

const pair = { projectId: 'p1', owner: { account: 'acc1' }, recipient: { user: NOTIFY_RECIPIENT.userId } };

function world({ email = NOTIFY_RECIPIENT.email, pref } = {}) {
  const grant = { id: 'g1', active: true, generation: 0, notified_generation: undefined };
  return {
    grant,
    entities: {
      User: { filter: async () => [{ id: NOTIFY_RECIPIENT.userId, email, share_push_notifications: pref }] },
      Account: { filter: async () => [{ id: 'acc1', name: 'Cinema Rooms' }] },
      Project: { filter: async () => [{ id: 'p1', name: 'Artcoustic Collaboration Test', client_name: 'SECRET CLIENT' }] },
      ProjectSharePilotGrant: {
        updateMany: async (q, u) => {
          const ok = grant.id === q.id && grant.active === q.active && grant.generation === q.generation &&
            grant.notified_generation !== q.notified_generation.$ne;
          if (ok) Object.assign(grant, u.$set);
          return { updated: ok ? 1 : 0 };
        },
      },
    },
  };
}
const run = (w, extra = {}) => {
  const sent = []; const failures = [];
  return notifyProjectShared({
    entities: w.entities, pair, grantId: 'g1', generation: w.grant.generation,
    send: async (m) => { sent.push(m); return extra.result ?? { ok: true }; },
    onFailure: async (f) => failures.push(f), ...extra.args,
  }).then((r) => ({ r, sent, failures }));
};

// 1. sends once with the right content and no client name
let w = world();
let o = await run(w);
assert.equal(o.r.sent, true);
assert.equal(o.sent[0].title, 'New project shared');
assert.equal(o.sent[0].message, 'Cinema Rooms has shared Artcoustic Collaboration Test with you.');
assert.equal(o.sent[0].url, APP_LINK);
assert.ok(!JSON.stringify(o.sent[0]).includes('SECRET CLIENT'));

// 2. repeat request for the same generation does not notify again
o = await run(w);
assert.equal(o.r.reason, 'already_notified'); assert.equal(o.sent.length, 0);

// 3. genuine re-share (new generation) notifies again
w.grant.generation = 2;
o = await run(w);
assert.equal(o.r.sent, true);

// 4. opted out / wrong account never sends
o = await run(world({ pref: false })); assert.equal(o.r.reason, 'opted_out'); assert.equal(o.sent.length, 0);
o = await run(world({ email: 'someone@else.com' })); assert.equal(o.r.reason, 'recipient_mismatch'); assert.equal(o.sent.length, 0);
o = await notifyProjectShared({ entities: world().entities, pair: { ...pair, recipient: { user: 'other' } }, grantId: 'g1', generation: 0, send: async () => assert.fail('no send') });
assert.equal(o.reason, 'not_applicable');

// 5. delivery failure is reported, never thrown
o = await run(world(), { result: { ok: false, detail: 'Pushover HTTP 400' } });
assert.equal(o.r.reason, 'failed'); assert.equal(o.failures[0].detail, 'Pushover HTTP 400');
o = await run(world(), { args: { send: async () => { throw new Error('boom'); } } });
assert.equal(o.r.reason, 'failed');

// 6. Pushover request shape and error details never include credentials
let seen;
const okFetch = async (url, init) => { seen = { url, body: init.body }; return { ok: true, status: 200, json: async () => ({ status: 1 }) }; };
assert.deepEqual(await sendPushover({ token: 'TOK', user: 'USR', title: 'T', message: 'M', url: APP_LINK, fetchImpl: okFetch }), { ok: true });
assert.equal(seen.url, 'https://api.pushover.net/1/messages.json');
assert.ok(seen.body.includes('token=TOK') && seen.body.includes('user=USR'));
const bad = await sendPushover({ token: 'TOK', user: 'USR', title: 'T', message: 'M', fetchImpl: async () => ({ ok: false, status: 400, json: async () => ({ status: 0, errors: ['application token is invalid'] }) }) });
assert.equal(bad.ok, false); assert.ok(!bad.detail.includes('TOK'));
assert.equal((await sendPushover({ token: '', user: 'USR', title: 'T', message: 'M' })).ok, false);

// 7. a throwing notifier cannot affect the sharing response
const state = { id: 'g', active: false, generation: 0 };
const OWNER = '6b103d3c574489d675628ed6';
const service = {
  User: { filter: async (q) => [{ id: q.id, role: 'user', account_id: q.id === OWNER ? '6afeca03dd5d3a51b1bf7d1b' : '6a82f6d2eab0f206c223f012', is_verified: true, soundproof_access_enabled: true }] },
  AccountMembership: { filter: async (q) => [{ id: q.user_id === OWNER ? '6b10396782a1085403b7d33c' : '6a830ea1be5e4f5cc807b130', user_id: q.user_id, account_id: q.account_id, status: 'active', access_level: 'FULL_ACCESS' }] },
  Account: { filter: async (q) => [{ id: q.id, status: 'active', soundproof_eligible: true }] },
  Project: { filter: async () => [{ id: '6b103e348fe13e01d3ceeb65', account_id: '6afeca03dd5d3a51b1bf7d1b', dealer_account_id: 'fixture-dealer', active_version_id: '6b103e6fe85f530c041b642c' }] },
  ProjectVersion: { filter: async () => [{ id: '6b103e6fe85f530c041b642c', project_id: '6b103e348fe13e01d3ceeb65', account_id: '6afeca03dd5d3a51b1bf7d1b' }] },
  ProjectSharePilotGrant: {
    filter: async () => [{ ...state, project_id: '6b103e348fe13e01d3ceeb65', version_id: '6b103e6fe85f530c041b642c', owner_account_id: '6afeca03dd5d3a51b1bf7d1b', owner_user_id: OWNER, recipient_account_id: '6a82f6d2eab0f206c223f012', recipient_user_id: NOTIFY_RECIPIENT.userId }],
    updateMany: async () => { state.active = true; state.generation = 1; return { updated: 1 }; },
  },
};
let calls = [];
const res = await handlePilot(
  new Request('https://x/', { method: 'POST', body: JSON.stringify({ action: 'grant', project_id: '6b103e348fe13e01d3ceeb65' }) }),
  { enabled: true, authenticate: async () => ({ id: OWNER, role: 'user', account_id: '6afeca03dd5d3a51b1bf7d1b' }), service: () => service, notify: (a) => { calls.push(a); throw new Error('notifier exploded'); } },
);
assert.equal(res.status, 200); assert.deepEqual(await res.json(), { active: true });
assert.deepEqual(calls.map((c) => c.generation), [1]);

console.log('notify01-share-notification: all assertions passed');
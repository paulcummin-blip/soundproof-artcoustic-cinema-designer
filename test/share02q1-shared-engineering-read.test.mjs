import assert from 'node:assert/strict';
import { authoriseSharedEngineeringRead } from '../base44/shared/sharedProjectAuthority.js';
import { cacheMatchesSharedIdentity } from '../base44/shared/sharedEngineeringEvidence.js';
import { canonicalGrant } from '../base44/functions/projectSharePilot/handler.js';

const CR = '6afeca03dd5d3a51b1bf7d1b';
const OWNER = '6b103d3c574489d675628ed6';
const OWNER_SEAT = '6b10396782a1085403b7d33c';
const PAUL = '6a830b2bf5c2a90e258e4ba5';
const PAUL_ACC = '6a82f6d2eab0f206c223f012';
const PAUL_SEAT = '6a830ea1be5e4f5cc807b130';
const P = '6b12c45c7f5ab82cda166a8b';
const V = '6b12c4770d47da831e47f3bd';

const match = (r, q) => Object.entries(q).every(([k, v]) => r[k] === v);
const table = (rows) => ({ rows, filter: async (q = {}) => rows.filter((r) => match(r, q)).map((r) => ({ ...r })) });
const build = ({ active = true } = {}) => ({
  User: table([
    { id: OWNER, role: 'user', account_id: CR, is_verified: true, soundproof_access_enabled: true },
    { id: PAUL, role: 'user', account_id: PAUL_ACC, is_verified: true, soundproof_access_enabled: true },
    { id: 'stranger', role: 'user', account_id: 'other', is_verified: true, soundproof_access_enabled: true },
  ]),
  AccountMembership: table([
    { id: OWNER_SEAT, user_id: OWNER, account_id: CR, status: 'active', access_level: 'FULL_ACCESS' },
    { id: PAUL_SEAT, user_id: PAUL, account_id: PAUL_ACC, status: 'active', access_level: 'FULL_ACCESS' },
  ]),
  Account: table([CR, PAUL_ACC, 'other'].map((id) => ({ id, status: 'active', soundproof_eligible: true }))),
  Project: table([
    { id: P, account_id: CR, active_version_id: V },
    { id: 'unrelated', account_id: CR, active_version_id: 'uv' },
  ]),
  ProjectVersion: table([
    { id: V, project_id: P, account_id: CR },
    { id: 'v-other', project_id: 'unrelated', account_id: CR },
  ]),
  ProjectSharePilotGrant: table([
    { id: 'g1', created_date: '2026-12-01', project_id: P, version_id: V, owner_account_id: CR, owner_user_id: OWNER, recipient_account_id: PAUL_ACC, recipient_user_id: PAUL, active, generation: 1 },
  ]),
});
const OWNER_S = { id: OWNER, role: 'user', account_id: CR };
const PAUL_S = { id: PAUL, role: 'user', account_id: PAUL_ACC };

// Authorised collaborator and owner retrieval.
const ok = await authoriseSharedEngineeringRead(build(), PAUL_S, P, V);
assert.equal(ok.project.id, P); assert.equal(ok.version.id, V);
assert.ok(await authoriseSharedEngineeringRead(build(), OWNER_S, P, V));

// Incorrect project or version.
assert.equal(await authoriseSharedEngineeringRead(build(), PAUL_S, 'unrelated', 'v-other'), null);
assert.equal(await authoriseSharedEngineeringRead(build(), PAUL_S, P, 'v-other'), null);
assert.equal(await authoriseSharedEngineeringRead(build(), PAUL_S, P, 'nope'), null);
assert.equal(await authoriseSharedEngineeringRead(build(), PAUL_S, P, ''), null);

// Revoked grant.
assert.equal(await authoriseSharedEngineeringRead(build({ active: false }), PAUL_S, P, V), null);

// Unauthorised account / unauthenticated.
assert.equal(await authoriseSharedEngineeringRead(build(), { id: 'stranger', role: 'user', account_id: 'other' }, P, V), null);
assert.equal(await authoriseSharedEngineeringRead(build(), null, P, V), null);

// Disabled participant is refused.
const disabled = build(); disabled.User.rows.find((u) => u.id === PAUL).disabled = true;
assert.equal(await authoriseSharedEngineeringRead(disabled, PAUL_S, P, V), null);

// Evidence identity: missing cache is fine, conflicting cache is refused.
const project = { id: P, account_id: CR }; const version = { id: V };
assert.equal(cacheMatchesSharedIdentity(null, project, version), true);
assert.equal(cacheMatchesSharedIdentity({ project_id: P, version_id: V, account_id: CR }, project, version), true);
assert.equal(cacheMatchesSharedIdentity({ project_id: 'x', version_id: V }, project, version), false);
assert.equal(cacheMatchesSharedIdentity({ project_id: P, version_id: 'x' }, project, version), false);
assert.equal(cacheMatchesSharedIdentity({ project_id: P, version_id: V, account_id: 'other' }, project, version), false);

// Existing sharing authority export preserved.
assert.equal(canonicalGrant([{ id: 'a', active: true, created_date: '1' }]).id, 'a');

console.log('SHARE-02Q1 tests passed');
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  collaborativeTelemetryAccount, collaborativeTelemetryAttribution,
} from '../base44/shared/systemHealth/collaborativeTelemetryScope.js';

// System Health attribution for collaborators on ANY authorised shared project.
// It reuses the shared-project authority (owner account, explicit stored grant,
// verified collaborator seat). Internal fixtures only; no live data.

const PAUL = '6a830b2bf5c2a90e258e4ba5';
const PAUL_ACC = '6a82f6d2eab0f206c223f012';
const PAUL_SEAT = '6a830ea1be5e4f5cc807b130';
const AVEN = 'acct-avensys';
const RIBBLE = 'acct-ribble';
const CR = '6afeca03dd5d3a51b1bf7d1b';
const CR_USER = '6b103d3c574489d675628ed6';
const CR_SEAT = '6b10396782a1085403b7d33c';
const CR_PROJECT = '6b12c45c7f5ab82cda166a8b';
const CR_VERSION = '6b12c4770d47da831e47f3bd';

const user = (id, account, extra = {}) => ({ id, role: 'user', account_id: account, is_verified: true, soundproof_access_enabled: true, ...extra });
const seat = (id, userId, account, extra = {}) => ({ id, user_id: userId, account_id: account, status: 'active', access_level: 'FULL_ACCESS', ...extra });
const stamp = { authorised_by_user_id: 'u-ross', authorised_at: '2026-12-10T09:00:00.000Z' };

function world() {
  const records = {
    User: [
      user('u-ross', AVEN), user('u-ribble', RIBBLE), user(PAUL, PAUL_ACC), user(CR_USER, CR),
      user('u-ribble-owner', RIBBLE),
    ],
    AccountMembership: [
      seat('s-ross', 'u-ross', AVEN), seat('s-ribble', 'u-ribble', RIBBLE), seat(PAUL_SEAT, PAUL, PAUL_ACC),
      seat(CR_SEAT, CR_USER, CR), seat('s-ribble-owner', 'u-ribble-owner', RIBBLE),
    ],
    Account: [AVEN, RIBBLE, CR, PAUL_ACC].map((id) => ({ id, status: 'active', soundproof_eligible: true })),
    Project: [
      { id: 'pDixon', account_id: AVEN, dealer_account_id: 'aven-d', active_version_id: 'vDixon' },
      { id: 'pRibble', account_id: RIBBLE, dealer_account_id: 'rib-d', active_version_id: 'vRibble' },
      { id: CR_PROJECT, account_id: CR, dealer_account_id: 'cr-d', active_version_id: CR_VERSION },
    ],
    ProjectVersion: [
      { id: 'vDixon', project_id: 'pDixon', account_id: AVEN },
      { id: 'vRibble', project_id: 'pRibble', account_id: RIBBLE },
      { id: CR_VERSION, project_id: CR_PROJECT, account_id: CR },
    ],
    ProjectSharePilotGrant: [
      {
        id: 'g-dixon', project_id: 'pDixon', owner_account_id: AVEN, owner_user_id: 'u-ross',
        recipient_account_id: PAUL_ACC, recipient_user_id: PAUL, version_id: 'vDixon', active: true, generation: 1,
        created_date: '2026-12-10T09:00:00.000Z', ...stamp,
      },
      {
        id: 'g-cr', project_id: CR_PROJECT, owner_account_id: CR, owner_user_id: CR_USER,
        recipient_account_id: PAUL_ACC, recipient_user_id: PAUL, version_id: CR_VERSION, active: true, generation: 0,
        created_date: '2026-12-01T09:00:00.000Z',
      },
    ],
  };
  const entities = Object.fromEntries(Object.entries(records).map(([name, rows]) => [name, {
    filter: async (scope = {}) => rows.filter((row) => Object.entries(scope).every(([key, value]) => row[key] === value)).map((r) => ({ ...r })),
  }]));
  return { records, entities };
}
const paul = () => user(PAUL, PAUL_ACC);

test('an Avensys-style general dealer share attributes the collaborator to the originating dealer', async () => {
  const { entities } = world();
  const attribution = await collaborativeTelemetryAttribution(entities, paul(), 'pDixon', 'vDixon');
  assert.deepEqual(attribution, {
    ownerAccountId: AVEN, actingAccountId: PAUL_ACC, userId: PAUL, projectId: 'pDixon', versionId: 'vDixon',
  });
  assert.equal(await collaborativeTelemetryAccount(entities, paul(), 'pDixon', 'vDixon'), AVEN);
});

test('the existing Cinema Rooms share still attributes to Cinema Rooms', async () => {
  const { entities } = world();
  assert.equal(await collaborativeTelemetryAccount(entities, paul(), CR_PROJECT, CR_VERSION), CR);
});

test('unrelated accounts, owners and unshared projects are never attributed', async () => {
  const { entities } = world();
  assert.equal(await collaborativeTelemetryAccount(entities, user('u-ribble', RIBBLE), 'pDixon', 'vDixon'), null);
  assert.equal(await collaborativeTelemetryAccount(entities, user('u-ross', AVEN), 'pDixon', 'vDixon'), null);
  assert.equal(await collaborativeTelemetryAccount(entities, paul(), 'pRibble', 'vRibble'), null);
  assert.equal(await collaborativeTelemetryAccount(entities, paul(), 'pDixon', 'vRibble'), null);
  assert.equal(await collaborativeTelemetryAccount(entities, paul(), 'pDixon', 'other-version'), null);
  assert.equal(await collaborativeTelemetryAccount(entities, paul(), 'unknown', 'vDixon'), null);
  assert.equal(await collaborativeTelemetryAccount(entities, { ...paul(), account_id: RIBBLE }, 'pDixon', 'vDixon'), null);
});

test('a grant only attributes the project it names', async () => {
  const { entities, records } = world();
  records.ProjectSharePilotGrant.push({
    id: 'g-ribble', project_id: 'pRibble', owner_account_id: RIBBLE, owner_user_id: 'u-ribble-owner',
    recipient_account_id: PAUL_ACC, recipient_user_id: PAUL, active: true, generation: 0,
    created_date: '2026-12-10T09:00:00.000Z', ...stamp, authorised_by_user_id: 'u-ribble-owner',
  });
  assert.equal(await collaborativeTelemetryAccount(entities, paul(), 'pRibble', 'vRibble'), RIBBLE);
  assert.equal(await collaborativeTelemetryAccount(entities, paul(), 'pDixon', 'vDixon'), AVEN);
});

test('revoked, unstamped and ambiguous grants fail closed', async () => {
  let { entities, records } = world();
  records.ProjectSharePilotGrant[0].active = false;
  assert.equal(await collaborativeTelemetryAccount(entities, paul(), 'pDixon', 'vDixon'), null);

  ({ entities, records } = world());
  delete records.ProjectSharePilotGrant[0].authorised_by_user_id;
  assert.equal(await collaborativeTelemetryAccount(entities, paul(), 'pDixon', 'vDixon'), null);

  ({ entities, records } = world());
  records.ProjectSharePilotGrant.push({ ...records.ProjectSharePilotGrant[0], id: 'g-other', recipient_user_id: 'u-ribble', recipient_account_id: RIBBLE });
  assert.equal(await collaborativeTelemetryAccount(entities, paul(), 'pDixon', 'vDixon'), null);
});

test('an ineligible collaborator is never attributed', async () => {
  const { entities, records } = world();
  assert.equal(await collaborativeTelemetryAccount(entities, { ...paul(), soundproof_access_enabled: false }, 'pDixon', 'vDixon'), null);
  assert.equal(await collaborativeTelemetryAccount(entities, { ...paul(), is_verified: false }, 'pDixon', 'vDixon'), null);
  assert.equal(await collaborativeTelemetryAccount(entities, { ...paul(), role: 'admin' }, 'pDixon', 'vDixon'), null);
  records.Account.find((a) => a.id === AVEN).status = 'suspended';
  assert.equal(await collaborativeTelemetryAccount(entities, paul(), 'pDixon', 'vDixon'), null);
});
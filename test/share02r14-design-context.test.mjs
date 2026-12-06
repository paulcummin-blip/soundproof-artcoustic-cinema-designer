import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveDesignContextAccess } from '../base44/shared/designContext/designContextAccess.js';
import { PILOT_PAIRS } from '../base44/shared/sharedProjectAuthority.js';

test('Design Context service scope requires an editable share, and writes require its current idle lease', async () => {
  const pair = PILOT_PAIRS.find(p => p.adminCutover);
  const user = { id: pair.recipient.user, role: 'user' };
  const project = { id: pair.projectId, account_id: pair.owner.account, controlled_save: true };
  const version = { id: pair.versionId, project_id: project.id, account_id: project.account_id, controlled_save: true };
  const holder = { actor: user.id, session: 'session', fence: 3, expiresAt: Date.now() + 60_000 };
  const grant = {
    id: 'grant', project_id: project.id, owner_account_id: project.account_id, owner_user_id: pair.owner.user,
    recipient_account_id: pair.recipient.account, recipient_user_id: user.id, generation: 1, active: true, holder,
  };
  const people = [pair.recipient, pair.owner];
  const records = {
    SystemConfig: [{ share_pilot_enabled: true }],
    Project: [project], ProjectVersion: [version], ProjectSharePilotGrant: [grant],
    User: people.map(p => ({ id: p.user, role: 'user', account_id: p.account, is_verified: true, soundproof_access_enabled: true })),
    AccountMembership: people.map(p => ({ id: p.membership, user_id: p.user, account_id: p.account, access_level: 'FULL_ACCESS', status: 'active' })),
    Account: people.map(p => ({ id: p.account, status: 'active', soundproof_eligible: true })),
  };
  const service = Object.fromEntries(Object.entries(records).map(([key, rows]) => [key, {
    filter: async scope => rows.filter(row => Object.entries(scope).every(([k, v]) => row[k] === v)),
  }]));
  const base44 = { entities: { Project: { get: async () => { throw new Error('ownership'); } } }, asServiceRole: { entities: service } };
  const scope = { projectId: project.id, versionId: version.id };
  const edit = { write: true, editSession: 'session', fence: 3, editingEnabled: 'true' };
  const check = options => resolveDesignContextAccess(base44, user, { ...scope, ...options });
  assert.equal((await check()).entities, service);
  assert.equal((await check(edit)).entities, service);
  assert.equal((await check({ ...edit, fence: 2 })).status, 403);
  assert.equal((await check({ ...edit, editingEnabled: 'false' })).status, 403);
  assert.equal((await check({ versionId: 'foreign' })).status, 404);
  grant.pending = { id: 'pending' };
  assert.equal((await check(edit)).status, 409);
  grant.pending = null;
  holder.expiresAt = Date.now() - 1;
  assert.equal((await check(edit)).status, 403);
  grant.active = false;
  assert.equal((await check()).status, 404);
});

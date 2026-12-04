import test from 'node:test';
import assert from 'node:assert/strict';
import { collaborativeTelemetryAccount } from '../base44/shared/systemHealth/collaborativeTelemetryScope.js';

test('telemetry attribution fails closed outside the active controlled collaboration fixture', async () => {
  const project = '6b12c45c7f5ab82cda166a8b';
  const version = '6b12c4770d47da831e47f3bd';
  const ownerAccount = '6afeca03dd5d3a51b1bf7d1b';
  const recipient = {
    id: '6a830b2bf5c2a90e258e4ba5', account_id: '6a82f6d2eab0f206c223f012',
    role: 'user', is_verified: true, soundproof_access_enabled: true,
  };
  const grant = {
    project_id: project, owner_account_id: ownerAccount, owner_user_id: '6b103d3c574489d675628ed6',
    recipient_user_id: recipient.id, recipient_account_id: recipient.account_id, active: true, generation: 0,
  };
  const records = {
    Project: [{ id: project, account_id: ownerAccount, active_version_id: version, controlled_save: true }],
    ProjectVersion: [{ id: version, project_id: project, account_id: ownerAccount, controlled_save: true }],
    ProjectSharePilotGrant: [grant],
    AccountMembership: [{ id: '6a830ea1be5e4f5cc807b130', user_id: recipient.id, account_id: recipient.account_id, status: 'active', access_level: 'FULL_ACCESS' }],
    Account: [{ id: recipient.account_id, status: 'active', soundproof_eligible: true }],
  };
  const entities = Object.fromEntries(Object.entries(records).map(([name, rows]) => [name, {
    filter: async scope => rows.filter(row => Object.entries(scope).every(([key, value]) => row[key] === value)),
  }]));
  assert.equal(await collaborativeTelemetryAccount(entities, recipient, project, version), ownerAccount);
  assert.equal(await collaborativeTelemetryAccount(entities, recipient, project, 'another-version'), null);
  assert.equal(await collaborativeTelemetryAccount(entities, { ...recipient, id: 'other-user' }, project, version), null);
  records.ProjectSharePilotGrant.push({ ...grant });
  assert.equal(await collaborativeTelemetryAccount(entities, recipient, project, version), null);
  records.ProjectSharePilotGrant.pop();
  grant.active = false;
  assert.equal(await collaborativeTelemetryAccount(entities, recipient, project, version), null);
});

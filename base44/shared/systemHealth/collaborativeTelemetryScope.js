// Telemetry-only authority for the existing disposable collaborative pilot.
// Returning an account here never grants project reads or design writes.
const PROJECT_ID = '6b12c45c7f5ab82cda166a8b';
const VERSION_ID = '6b12c4770d47da831e47f3bd';
const OWNER_ACCOUNT_ID = '6afeca03dd5d3a51b1bf7d1b';
const OWNER_USER_ID = '6b103d3c574489d675628ed6';
const RECIPIENT_ACCOUNT_ID = '6a82f6d2eab0f206c223f012';
const RECIPIENT_USER_ID = '6a830b2bf5c2a90e258e4ba5';
const RECIPIENT_MEMBERSHIP_ID = '6a830ea1be5e4f5cc807b130';

async function unique(entity, scope) {
  const rows = await entity.filter(scope, '-id', 2);
  return Array.isArray(rows) && rows.length === 1 ? rows[0] : null;
}

export async function collaborativeTelemetryAccount(entities, user, projectId, versionId) {
  if (projectId !== PROJECT_ID || versionId !== VERSION_ID ||
      user?.id !== RECIPIENT_USER_ID || user.account_id !== RECIPIENT_ACCOUNT_ID ||
      user.role !== 'user' || user.is_verified !== true ||
      user.disabled === true || user.soundproof_access_enabled !== true) return null;
  const [project, version, grant, membership, account] = await Promise.all([
    unique(entities.Project, { id: projectId, account_id: OWNER_ACCOUNT_ID }),
    unique(entities.ProjectVersion, { id: versionId, project_id: projectId, account_id: OWNER_ACCOUNT_ID }),
    unique(entities.ProjectSharePilotGrant, {
      project_id: projectId, owner_account_id: OWNER_ACCOUNT_ID, owner_user_id: OWNER_USER_ID,
      recipient_account_id: RECIPIENT_ACCOUNT_ID, recipient_user_id: RECIPIENT_USER_ID,
    }),
    unique(entities.AccountMembership, { user_id: RECIPIENT_USER_ID, account_id: RECIPIENT_ACCOUNT_ID }),
    unique(entities.Account, { id: RECIPIENT_ACCOUNT_ID }),
  ]);
  return project?.active_version_id === versionId &&
    project.controlled_save === true && version?.controlled_save === true &&
    grant?.active === true && Number.isSafeInteger(grant.generation) && grant.generation >= 0 &&
    membership?.id === RECIPIENT_MEMBERSHIP_ID && membership.status === 'active' &&
    membership.access_level === 'FULL_ACCESS' && account?.status === 'active' &&
    account.soundproof_eligible === true &&
    (account.soundproof_access_expires_at == null || Date.parse(account.soundproof_access_expires_at) > Date.now())
    ? OWNER_ACCOUNT_ID : null;
}

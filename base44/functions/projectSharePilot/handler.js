import { projectDesign } from './design.js';

const projectId = '6b0f16007eeae8b7d6170648';
const versionId = '6b0f160af23a09aa45629fe9';
const owner = {
  user: '6a830b2bf5c2a90e258e4ba5',
  account: '6a82f6d2eab0f206c223f012',
  membership: '6a830ea1be5e4f5cc807b130',
};
const recipient = {
  user: '6b08826467dcc0a46e0305e5',
  account: '6afec9e83b4359ee843e1b36',
  membership: '6b06e1a3961ff1a3933ccdbf',
};
const scope = {
  project_id: projectId,
  version_id: versionId,
  owner_account_id: owner.account,
  owner_user_id: owner.user,
  recipient_account_id: recipient.account,
  recipient_user_id: recipient.user,
};
const actions = { grant: owner, revoke: owner, status: owner, list: recipient, open: recipient };
const reply = (status, data) => Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
async function one(entity, query) {
  const rows = await entity.filter(query, '-created_date', 2);
  return Array.isArray(rows) && rows.length === 1 &&
    Object.entries(query).every(([key, value]) => rows[0][key] === value) ? rows[0] : null;
}
async function participant(entities, identity) {
  const user = await one(entities.User, { id: identity.user });
  if (user?.role !== 'user' || user.account_id !== identity.account || user.is_verified !== true ||
      user.disabled === true || user.soundproof_access_enabled !== true) return null;
  const seat = await one(entities.AccountMembership, { user_id: identity.user, account_id: identity.account });
  if (seat?.id !== identity.membership || seat.status !== 'active' || seat.access_level !== 'FULL_ACCESS') return null;
  const account = await one(entities.Account, { id: identity.account });
  if (account?.status !== 'active' || account.soundproof_eligible !== true) return null;
  const expiry = account.soundproof_access_expires_at;
  return expiry == null || Date.parse(expiry) > Date.now() ? account : null;
}
export async function handlePilot(request, { enabled, authenticate, service }) {
  const denied = () => reply(403, { error: 'PILOT_DENIED' });
  if (enabled !== true) return reply(404, { error: 'PILOT_DISABLED' });
  if (request.method !== 'POST') return reply(405, { error: 'METHOD_NOT_ALLOWED' });
  try {
    const session = await authenticate();
    if (!session) return reply(401, { error: 'SIGN_IN_REQUIRED' });
    if (session.role !== 'user' || (session.id !== owner.user && session.id !== recipient.user)) return denied();
    const body = await request.json().catch(() => null);
    if (!body || !Object.hasOwn(actions, body.action) || Object.keys(body).some(key => !['action', 'project_id'].includes(key))) return denied();
    if ((body.action === 'list' ? body.project_id !== undefined : body.project_id !== projectId) ||
        session.id !== actions[body.action].user) return denied();
    const entities = service();
    const ownerAccount = await participant(entities, owner);
    if (!ownerAccount || (body.action !== 'revoke' && !await participant(entities, recipient))) return denied();
    const grant = await one(entities.ProjectSharePilotGrant, scope);
    if (!grant || typeof grant.active !== 'boolean' || !Number.isSafeInteger(grant.generation) ||
        grant.generation < 0 || grant.generation >= Number.MAX_SAFE_INTEGER) return denied();
    // Revocation remains possible if the owner switches the active version.
    if (body.action !== 'revoke') {
      const project = await one(entities.Project, { id: projectId, account_id: owner.account, active_version_id: versionId });
      if (!project) return denied();
      if (body.action === 'status') return reply(200, { active: grant.active });
      if (body.action === 'list' && !grant.active) return reply(200, { projects: [] });
      if (body.action === 'open' && !grant.active) return denied();
      const version = await one(entities.ProjectVersion, { id: versionId, project_id: projectId, account_id: owner.account });
      if (!version) return denied();
      if (body.action === 'open' || body.action === 'list') {
        const current = await one(entities.ProjectSharePilotGrant, { ...scope, id: grant.id, generation: grant.generation, active: true });
        if (!current) return denied();
        const summary = { id: project.id, name: project.name, originating_account: ownerAccount.name, active_version_id: version.id, read_only: true };
        return body.action === 'list' ? reply(200, { projects: [summary] }) :
          reply(200, { project: summary, version: { id: version.id, name: version.version_name, number: version.version_number }, design: projectDesign(project, version) });
      }
    }
    const active = body.action === 'grant';
    if (grant.active === active) return reply(200, { active });
    const updated = await entities.ProjectSharePilotGrant.updateMany(
      { ...scope, id: grant.id, generation: grant.generation, active: grant.active },
      { $set: { active, generation: grant.generation + 1 } },
    );
    return updated?.updated === 1 ? reply(200, { active }) : reply(409, { error: 'GRANT_CHANGED' });
  } catch {
    return reply(503, { error: 'PILOT_UNAVAILABLE' });
  }
}

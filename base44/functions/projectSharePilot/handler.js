import { projectDesign } from './design.js';

// Pin both IDs after the approved Sales UK test design has been saved.
const projectId = '6b0ff86fd92c4be615ed8710';
const versionId = '6b0ff8d86845fe0870c707bb';
const recipient = {
  user: '6a830b2bf5c2a90e258e4ba5',
  account: '6a82f6d2eab0f206c223f012',
  membership: '6a830ea1be5e4f5cc807b130',
};
const owner = {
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
const actions = { grant: owner, revoke: owner, status: owner, list: recipient, open: recipient, read_shared: recipient };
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
    if (!projectId || !versionId) return denied();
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
      if (body.action === 'read_shared' && !grant.active) return denied();
      const version = await one(entities.ProjectVersion, { id: versionId, project_id: projectId, account_id: owner.account });
      if (!version) return denied();
      if (body.action === 'open' || body.action === 'list' || body.action === 'read_shared') {
        const current = await one(entities.ProjectSharePilotGrant, { ...scope, id: grant.id, generation: grant.generation, active: true });
        if (!current) return denied();
        // The list summary carries enough of the persisted Project fields for the
        // Projects grid card (name, client, status, design config) plus the
        // originating dealer name and read-only flag. The full persisted record
        // is returned only by read_shared when the System Designer is opened.
        const savedDesign = version.design_state;
        const statusRows = project.project_status && body.action === 'list'
          ? await entities.ProjectStatus.filter({ account_id: owner.account, status_id: project.project_status })
          : [];
        const matchingStatuses = Array.isArray(statusRows)
          ? statusRows.filter(row => row.account_id === owner.account && row.status_id === project.project_status)
          : [];
        const status = matchingStatuses.find(row => !row.is_archived) || matchingStatuses[0];
        const summary = {
          id: project.id,
          name: project.name,
          client_name: project.client_name || null,
          project_reference: project.project_reference || null,
          project_status: project.project_status ?? null,
          project_status_label: status?.label ?? null,
          project_status_color: status?.color ?? null,
          dolby_config: savedDesign?.dolby_config ?? null,
          room_length: project.room_length || null,
          room_width: project.room_width || null,
          room_height: project.room_height || null,
          screen_size: savedDesign?.screen_size || null,
          subwooferInstances: Array.isArray(savedDesign?.subwooferInstances) ? savedDesign?.subwooferInstances : null,
          front_subs_cfg: savedDesign?.front_subs_cfg || null,
          rear_subs_cfg: savedDesign?.rear_subs_cfg || null,
          target_spl: savedDesign?.target_spl ?? null,
          spl_config: savedDesign?.spl_config ?? null,
          seating_positions: savedDesign?.seating_positions ?? null,
          created_date: project.created_date ?? null,
          lifecycle_status: project.lifecycle_status ?? null,
          originating_account: ownerAccount.name,
          active_version_id: version.id,
          version_number: version.version_number ?? null,
          version_name: version.version_name ?? null,
          read_only: true,
        };
        if (body.action === 'list') return reply(200, { projects: [summary] });
        if (body.action === 'open') {
          return reply(200, { project: summary, version: { id: version.id, name: version.version_name, number: version.version_number }, design: projectDesign(project, version) });
        }
        // read_shared — return curated Project and ProjectVersion records so
        // the recipient's normal System Designer hydration path
        // (projectReadCache → ProjectDesignHydrator → useProjectLoader) receives
        // the authoritative saved design, not a simplified approximation. The
        // grant, participant, project identity and authorised version are
        // revalidated above and via the conditional grant read.
        //
        // DATA BOUNDARY: only persisted design and identity fields travel in
        // the response. Purely commercial, administrative and analytics fields
        // that the recipient never needs for System Designer hydration or
        // project-card display are stripped, so the response does not expose
        // unrelated account information, commercial infrastructure, internal
        // lock state, private file references or analytics telemetry. The
        // complete saved design (every design field on the Project and the
        // full design_state on the ProjectVersion) is preserved without
        // approximation.
        const STRIP_PROJECT = [
          'commercial_outcome', 'professional_activated_date',
          'activation_ledger_entry_id', 'commercial_source', 'promotion_id',
          'creation_lock_holder', 'creation_lock_held_at',
          'metrics_last_opened', 'metrics_last_modified', 'metrics_session_count',
          'metrics_total_minutes_used', 'metrics_reports_generated',
          'metrics_bass_simulations_run', 'metrics_exports',
          'last_age_reviewed_at', 'created_by_name',
          // CHECK #3: the immutable Portal Dealer Account UUID and internal
          // project notes are unnecessary for System Designer hydration or
          // project-card display, and are stripped so the response does not
          // expose unrelated account infrastructure or private dealer notes.
          'dealer_account_id', 'notes',
        ];
        const safeProject = {};
        for (const [k, v] of Object.entries(project)) {
          if (!STRIP_PROJECT.includes(k)) safeProject[k] = v;
        }
        const safeVersion = {
          id: version.id,
          project_id: version.project_id,
          account_id: version.account_id,
          version_number: version.version_number,
          version_name: version.version_name,
          design_state: version.design_state,
        };
        return reply(200, { project: safeProject, version: safeVersion });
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
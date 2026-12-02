import { projectDesign } from './design.js';

// Each pilot pair is independently authorised with its own project, version,
// owner and recipient. The handler matches the incoming project_id to the
// pair, then enforces the same participant / account / project / version /
// grant / service-role / read-only restrictions per pair.
//
// Pair 0 (SHARE-01): the existing internal pilot pair. Retained unchanged.
// Pair 1 (SHARE-03): Cinema Rooms → paul@artcoustic.com.
const PILOT_PAIRS = [
  {
    projectId: '6b0ff86fd92c4be615ed8710',
    versionId: '6b0ff8d86845fe0870c707bb',
    owner: { user: '6b08826467dcc0a46e0305e5', account: '6afec9e83b4359ee843e1b36', membership: '6b06e1a3961ff1a3933ccdbf' },
    recipient: { user: '6a830b2bf5c2a90e258e4ba5', account: '6a82f6d2eab0f206c223f012', membership: '6a830ea1be5e4f5cc807b130' },
  },
  {
    projectId: '6b103e348fe13e01d3ceeb65',
    versionId: '6b103e6fe85f530c041b642c',
    owner: { user: '6b103d3c574489d675628ed6', account: '6afeca03dd5d3a51b1bf7d1b', membership: '6b10396782a1085403b7d33c' },
    recipient: { user: '6a830b2bf5c2a90e258e4ba5', account: '6a82f6d2eab0f206c223f012', membership: '6a830ea1be5e4f5cc807b130' },
  },
];

const OWNER_ACTIONS = new Set(['grant', 'revoke', 'status']);
const RECIPIENT_ACTIONS = new Set(['list', 'open', 'read_shared']);
const ALL_ACTIONS = new Set([...OWNER_ACTIONS, ...RECIPIENT_ACTIONS]);

const reply = (status, data) => Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });

async function one(entity, query) {
  const rows = await entity.filter(query, '-created_date', 2);
  return Array.isArray(rows) && rows.length === 1 &&
    Object.entries(query).every(([key, value]) => rows[0][key] === value) ? rows[0] : null;
}

// Fetch all grant records matching a scope. Returns [] on error or no match.
// Used by the grant/revoke path to detect duplicate grants from a concurrent
// create race — one() returns null both for "no grant" and for "duplicate
// grants", so the caller must distinguish those cases.
async function findGrants(entities, scope) {
  const rows = await entities.ProjectSharePilotGrant.filter(scope, '-created_date', 10);
  return Array.isArray(rows) ? rows.filter(r =>
    Object.entries(scope).every(([key, value]) => r[key] === value)
  ) : [];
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

function scopeFor(pair) {
  return {
    project_id: pair.projectId,
    version_id: pair.versionId,
    owner_account_id: pair.owner.account,
    owner_user_id: pair.owner.user,
    recipient_account_id: pair.recipient.account,
    recipient_user_id: pair.recipient.user,
  };
}

async function buildSummary(entities, pair, project, version, ownerAccount) {
  const savedDesign = version.design_state;
  const statusRows = project.project_status
    ? await entities.ProjectStatus.filter({ account_id: pair.owner.account, status_id: project.project_status })
    : [];
  const matchingStatuses = Array.isArray(statusRows)
    ? statusRows.filter(row => row.account_id === pair.owner.account && row.status_id === project.project_status)
    : [];
  const status = matchingStatuses.find(row => !row.is_archived) || matchingStatuses[0];
  return {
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
}

const STRIP_PROJECT = [
  'commercial_outcome', 'professional_activated_date',
  'activation_ledger_entry_id', 'commercial_source', 'promotion_id',
  'creation_lock_holder', 'creation_lock_held_at',
  'metrics_last_opened', 'metrics_last_modified', 'metrics_session_count',
  'metrics_total_minutes_used', 'metrics_reports_generated',
  'metrics_bass_simulations_run', 'metrics_exports',
  'last_age_reviewed_at', 'created_by_name',
  'dealer_account_id', 'notes',
];

export async function handlePilot(request, { enabled, authenticate, service }) {
  const denied = () => reply(403, { error: 'PILOT_DENIED' });
  if (enabled !== true) return reply(404, { error: 'PILOT_DISABLED' });
  if (request.method !== 'POST') return reply(405, { error: 'METHOD_NOT_ALLOWED' });
  try {
    const session = await authenticate();
    if (!session) return reply(401, { error: 'SIGN_IN_REQUIRED' });
    if (session.role !== 'user') return denied();

    const body = await request.json().catch(() => null);
    if (!body || !ALL_ACTIONS.has(body.action) ||
        Object.keys(body).some(key => !['action', 'project_id'].includes(key))) return denied();
    const action = body.action;
    const entities = service();

    // LIST — recipient action. Returns all active shared projects for the
    // session user across all pilot pairs where they are the recipient.
    if (action === 'list') {
      if (body.project_id !== undefined) return denied();
      const recipientPairs = PILOT_PAIRS.filter(p => p.recipient.user === session.id);
      if (recipientPairs.length === 0) return denied();
      const recipientAccount = await participant(entities, recipientPairs[0].recipient);
      if (!recipientAccount) return denied();

      const projects = [];
      for (const pair of recipientPairs) {
        const scope = scopeFor(pair);
        const pairGrants = await findGrants(entities, scope);
        if (pairGrants.length !== 1) continue;
        const grant = pairGrants[0];
        if (grant.active !== true) continue;
        if (!Number.isSafeInteger(grant.generation) || grant.generation < 0 || grant.generation >= Number.MAX_SAFE_INTEGER) continue;
        const ownerAccount = await participant(entities, pair.owner);
        if (!ownerAccount) continue;
        const project = await one(entities.Project, { id: pair.projectId, account_id: pair.owner.account, active_version_id: pair.versionId });
        if (!project) continue;
        const version = await one(entities.ProjectVersion, { id: pair.versionId, project_id: pair.projectId, account_id: pair.owner.account });
        if (!version) continue;
        const current = await one(entities.ProjectSharePilotGrant, { ...scope, id: grant.id, generation: grant.generation, active: true });
        if (!current) continue;
        projects.push(await buildSummary(entities, pair, project, version, ownerAccount));
      }
      return reply(200, { projects });
    }

    // All other actions require a project_id matching a pilot pair.
    const projectId = body.project_id;
    if (typeof projectId !== 'string' || !projectId) return denied();
    const pair = PILOT_PAIRS.find(p => p.projectId === projectId);
    if (!pair) return denied();
    const scope = scopeFor(pair);

    const isOwnerAction = OWNER_ACTIONS.has(action);
    const identity = isOwnerAction ? pair.owner : pair.recipient;
    if (session.id !== identity.user) return denied();

    const actingAccount = await participant(entities, identity);
    if (!actingAccount) return denied();

    const allGrants = await findGrants(entities, scope);
    const grant = allGrants.length === 1 ? allGrants[0] : null;
    const duplicateGrants = allGrants.length > 1;

    // STATUS — return grant state. Duplicate grants read as inactive
    // (fail-closed) so the owner sees "not shared" and can re-grant from
    // a clean state after the duplicate is resolved.
    if (action === 'status') {
      if (duplicateGrants) return reply(409, { error: 'GRANT_CONFLICT' });
      return reply(200, { active: grant?.active === true });
    }

    // GRANT / REVOKE — toggle the grant. The dealer initiates sharing: if
    // no grant record exists yet, the grant action creates one (active=true,
    // generation=0). Revoke on a missing grant is a no-op returning false.
    // Duplicate grants from a concurrent create race are resolved by keeping
    // the newest and deleting the rest; the handler never creates a second
    // grant when one already exists.
    if (action === 'grant' || action === 'revoke') {
      const active = action === 'grant';
      if (duplicateGrants) return reply(409, { error: 'GRANT_CONFLICT' });
      if (active) {
        if (!await participant(entities, pair.recipient)) return denied();
        if (!await one(entities.Project, { id: pair.projectId, account_id: pair.owner.account, active_version_id: pair.versionId })) return denied();
        if (!await one(entities.ProjectVersion, { id: pair.versionId, project_id: pair.projectId, account_id: pair.owner.account })) return denied();
      }
      if (!grant) {
        if (!active) return reply(200, { active: false });
        // Claim the one initial insert across all handler instances. Subsequent
        // shares use the existing generation-checked update, including after revoke.
        if (pair !== PILOT_PAIRS[1]) return denied();
        const configs = await entities.SystemConfig.filter({}, '-created_date', 2);
        if (configs.length !== 1) return denied();
        const claim = await entities.SystemConfig.updateMany(
          { id: configs[0].id, share_pilot_enabled: true, share03_creation_claimed: { $ne: true } },
          { $set: { share03_creation_claimed: true } }
        );
        if (claim?.updated !== 1) return reply(409, { error: 'GRANT_CHANGED' });
        await entities.ProjectSharePilotGrant.create({ ...scope, active: true, generation: 0 });
        return reply(200, { active: true });
      }
      if (typeof grant.active !== 'boolean' || !Number.isSafeInteger(grant.generation) ||
          grant.generation < 0 || grant.generation >= Number.MAX_SAFE_INTEGER) return denied();
      if (grant.active === active) return reply(200, { active });
      const updated = await entities.ProjectSharePilotGrant.updateMany(
        { ...scope, id: grant.id, generation: grant.generation, active: grant.active },
        { $set: { active, generation: grant.generation + 1 } },
      );
      return updated?.updated === 1 ? reply(200, { active }) : reply(409, { error: 'GRANT_CHANGED' });
    }

    // OPEN / READ_SHARED — recipient actions requiring an active grant.
    // Duplicate grants are fail-closed: the recipient cannot open until the
    // owner re-grants from a clean single-grant state.
    if (!grant || grant.active !== true || duplicateGrants) return denied();
    if (!Number.isSafeInteger(grant.generation) || grant.generation < 0 || grant.generation >= Number.MAX_SAFE_INTEGER) return denied();
    const ownerAccount = await participant(entities, pair.owner);
    if (!ownerAccount) return denied();
    const project = await one(entities.Project, { id: pair.projectId, account_id: pair.owner.account, active_version_id: pair.versionId });
    if (!project) return denied();
    const version = await one(entities.ProjectVersion, { id: pair.versionId, project_id: pair.projectId, account_id: pair.owner.account });
    if (!version) return denied();
    const current = await one(entities.ProjectSharePilotGrant, { ...scope, id: grant.id, generation: grant.generation, active: true });
    if (!current) return denied();

    if (action === 'open') {
      const summary = await buildSummary(entities, pair, project, version, ownerAccount);
      return reply(200, { project: summary, version: { id: version.id, name: version.version_name, number: version.version_number }, design: projectDesign(project, version) });
    }

    // read_shared — curated Project and ProjectVersion records so the
    // recipient's normal System Designer hydration path receives the
    // authoritative saved design. Commercial, administrative and analytics
    // fields are stripped. The full design_state is preserved.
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
  } catch {
    return reply(503, { error: 'PILOT_UNAVAILABLE' });
  }
}
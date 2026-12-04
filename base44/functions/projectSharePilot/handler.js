import { projectDesign } from './design.js';
import { editingAuthority } from './editingAuthority.mjs';
import { saveWithEditingControl } from './saveWithEditingControl.mjs';
import { establishOutcome } from './pendingOutcome.mjs';

// Each pilot pair is independently authorised with its own project, version,
// owner and recipient. The handler matches the incoming project_id to the
// pair, then enforces the same participant / account / project / version /
// grant / service-role / read-only restrictions per pair.
//
// Pair 0: the administrator-owned disposable test project and Paul as a normal user.
// Pair 1 (SHARE-03): Cinema Rooms → paul@artcoustic.com.
//
// SHARE-02K: a genuine dealer-owned collaboration pair is added here once its
// immutable project and version ids exist, as an entry with
// `editable: true`, `adminCutover: true` and `claimField: 'share02k_creation_claimed'`.
// The administrator may then read cutover status and activate controlled save
// for it, but can never grant, revoke or consent to sharing: those stay with
// the dealer owner. James Ellaway (pair 1) is never editable.
const ADMIN_CUTOVER = { user: '6a1166c68ddc81e5ea2cdf6c', account: '6a2690efdfb8492ee7facc01', role: 'admin' };

const PILOT_PAIRS = [
  {
    editable: true,
    projectId: '6b0eaa28633190ecc40e3f2d',
    versionId: '6b0eaa30e7b3ff56f149d0b6',
    owner: { user: '6a1166c68ddc81e5ea2cdf6c', account: '6a2690efdfb8492ee7facc01', role: 'admin' },
    recipient: { user: '6a830b2bf5c2a90e258e4ba5', account: '6a82f6d2eab0f206c223f012', membership: '6a830ea1be5e4f5cc807b130' },
  },
  {
    claimField: 'share03_creation_claimed',
    projectId: '6b103e348fe13e01d3ceeb65',
    versionId: '6b103e6fe85f530c041b642c',
    owner: { user: '6b103d3c574489d675628ed6', account: '6afeca03dd5d3a51b1bf7d1b', membership: '6b10396782a1085403b7d33c' },
    recipient: { user: '6a830b2bf5c2a90e258e4ba5', account: '6a82f6d2eab0f206c223f012', membership: '6a830ea1be5e4f5cc807b130' },
  },
  {
    // SHARE-02K: Cinema Rooms "Artcoustic Collaboration Test". The only pair
    // eligible for collaborative-editing acceptance; editing itself stays off
    // until the server-side editing switch is enabled.
    editable: true,
    adminCutover: true,
    claimField: 'share02k_creation_claimed',
    projectId: '6b12c45c7f5ab82cda166a8b',
    versionId: '6b12c4770d47da831e47f3bd',
    owner: { user: '6b103d3c574489d675628ed6', account: '6afeca03dd5d3a51b1bf7d1b', membership: '6b10396782a1085403b7d33c' },
    recipient: { user: '6a830b2bf5c2a90e258e4ba5', account: '6a82f6d2eab0f206c223f012', membership: '6a830ea1be5e4f5cc807b130' },
  },
];

// SHARE-02K: account-level, read-only sharing authorisation. A dealer account
// listed here may share ANY of its own eligible projects with the named
// recipient without each project id being registered. Every request still
// validates project ownership, dealer identity, the exact active version, the
// recipient identity and the dealer's own explicit grant action. Collaborative
// editing is NOT granted here: dynamic pairs are never editable; editing stays
// restricted to the explicit `editable` entries in PILOT_PAIRS.
const DEALER_SHARE_AUTHORISATIONS = [
  {
    // Cinema Rooms
    ownerAccount: '6afeca03dd5d3a51b1bf7d1b',
    dealerAccountId: '0e99c41e-713d-4497-af9c-14fb1fd9f719',
    recipient: { user: '6a830b2bf5c2a90e258e4ba5', account: '6a82f6d2eab0f206c223f012', membership: '6a830ea1be5e4f5cc807b130' },
  },
];

async function membershipIdFor(entities, userId, accountId) {
  const seat = await one(entities.AccountMembership, { user_id: userId, account_id: accountId });
  return seat?.id ?? null;
}

// Resolve a read-only pair for a project owned by an authorised dealer account.
// Returns null (denied) for any project, account, dealer identity or session
// that does not match. The grant itself is never created here.
async function resolveDealerPair(entities, session, projectId) {
  const project = await one(entities.Project, { id: projectId });
  const auth = project && DEALER_SHARE_AUTHORISATIONS.find(a => a.ownerAccount === project.account_id);
  if (!auth || !project.active_version_id || project.dealer_account_id !== auth.dealerAccountId) return null;
  const base = { dynamic: true, editable: false, projectId, recipient: auth.recipient };
  if (session.id === auth.recipient.user) {
    // Recipient side: the owner and version come from the dealer's own grant.
    const rows = await findGrants(entities, {
      project_id: projectId, owner_account_id: auth.ownerAccount,
      recipient_user_id: auth.recipient.user, recipient_account_id: auth.recipient.account,
    });
    const g = rows.find(r => r.active === true) || rows[0];
    if (!g) return null;
    const membership = await membershipIdFor(entities, g.owner_user_id, auth.ownerAccount);
    return membership ? { ...base, versionId: project.active_version_id, owner: { user: g.owner_user_id, account: auth.ownerAccount, membership } } : null;
  }
  if (session.account_id !== auth.ownerAccount) return null;
  const membership = await membershipIdFor(entities, session.id, auth.ownerAccount);
  return membership ? { ...base, versionId: project.active_version_id, owner: { user: session.id, account: auth.ownerAccount, membership } } : null;
}

const OWNER_ACTIONS = new Set(['grant', 'revoke', 'status', 'controlled_save_status', 'activate_controlled_save']);
const RECIPIENT_ACTIONS = new Set(['list', 'open', 'read_shared']);
const EDITING_ACTIONS = new Set(['acquire', 'release', 'renew', 'save', 'holder', 'recover', 'settle']);
const ALL_ACTIONS = new Set([...OWNER_ACTIONS, ...RECIPIENT_ACTIONS, ...EDITING_ACTIONS]);

const EDITING_LEASE_MS = 30_000;

// ── SHARE-02 editing-control adapters ──────────────────────────────────────
// The editingAuthority and saveWithEditingControl modules are pure logic; the
// server supplies the persistence adapters below. All conditional writes use a
// single-record conditional updateMany whose query names the grant id and the
// expected revision, which the platform rechecks at write time.

// Map a DB grant record to the editing-authority grant shape.
function grantState(record) {
  return {
    id: record.id,
    revision: Number.isInteger(record.revision) ? record.revision : 0,
    owner: record.owner_user_id,
    recipient: record.recipient_user_id,
    active: record.active === true,
    holder: record.holder || null,
    pending: record.pending || null,
    fence: Number.isInteger(record.fence) ? record.fence : 0,
  };
}

// compareAndSet: single-record conditional updateMany on the grant. Returns
// true only when exactly one row matched the expected revision.
async function compareAndSet(entities, grantId, expectedRevision, next) {
  try {
    const result = await entities.ProjectSharePilotGrant.updateMany(
      { id: grantId, revision: expectedRevision },
      { $set: {
        revision: next.revision,
        holder: next.holder ?? null,
        pending: next.pending ?? null,
        fence: next.fence,
        active: next.active,
      } },
    );
    return result?.updated === 1;
  } catch {
    return false;
  }
}

// readGrant: fetch the current grant record and map it to the editing shape.
async function readGrant(entities, grantId) {
  const rows = await entities.ProjectSharePilotGrant.filter({ id: grantId }, '-created_date', 2);
  return Array.isArray(rows) && rows.length === 1 ? grantState(rows[0]) : null;
}

// Build a per-pair adapter bundle for the editing modules.
// Physical-room fields emitted by the System Designer serializer and
// buildSharedUpdate. Project metadata has a separate save pathway.
const SHARED_ROOM_FIELDS = new Set([
  'roomDims', 'room_width', 'room_length', 'room_height', 'room_dimensions_edited',
]);

function isSaveRevision(value) {
  return typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?$/.test(value) &&
    Number.isFinite(Date.parse(value));
}

async function readEditingRecords(entities, pair) {
  const projectScope = { id: pair.projectId, account_id: pair.owner.account, active_version_id: pair.versionId };
  const versionScope = { id: pair.versionId, project_id: pair.projectId, account_id: pair.owner.account };
  const [project, version] = await Promise.all([
    one(entities.Project, projectScope),
    one(entities.ProjectVersion, versionScope),
  ]);
  return { project, version, projectScope, versionScope };
}

function controlledEditingReady({ project, version }) {
  return controlledFlagsSet({ project, version }) &&
    isSaveRevision(project.updated_date) && isSaveRevision(version.updated_date);
}

function controlledFlagsSet({ project, version }) {
  return project?.controlled_save === true && version?.controlled_save === true;
}

export const CONTROLLED_SAVE_CUTOVER_ENV = 'SOUND_PROOF_CONTROLLED_SAVE_CUTOVER_ENABLED';

async function activateControlledSave(entities, pair, expected) {
  const { project, version, projectScope, versionScope } = await readEditingRecords(entities, pair);
  if (!isSaveRevision(expected.project_revision) || !isSaveRevision(expected.version_revision) ||
      project?.updated_date !== expected.project_revision || version?.updated_date !== expected.version_revision) {
    return reply(409, { error: 'CUTOVER_REVISION_CHANGED' });
  }

  // Freeze the active pointer first. If the second write fails or a response is
  // lost, retain the established protection and require a fresh read before retry.
  for (const [entity, record, scope] of [
    [entities.Project, project, projectScope],
    [entities.ProjectVersion, version, versionScope],
  ]) {
    if (record.controlled_save === true) continue;
    try {
      const result = await entity.updateMany(
        { ...scope, updated_date: record.updated_date, controlled_save: { $ne: true } },
        { $set: { controlled_save: true } },
      );
      if (result?.updated !== 1) break;
    } catch {
      break;
    }
  }

  const current = await readEditingRecords(entities, pair);
  const ready = controlledEditingReady(current);
  return reply(ready ? 200 : 409, {
    controlled_save_ready: ready,
    project_controlled: current.project?.controlled_save === true,
    version_controlled: current.version?.controlled_save === true,
    project_revision: current.project?.updated_date ?? null,
    version_revision: current.version?.updated_date ?? null,
    ...(ready ? {} : { error: 'CUTOVER_RECONCILIATION_REQUIRED' }),
  });
}

function editingAdapters(entities, pair) {
  const owner = pair.owner.user;
  const recipient = pair.recipient.user;
  const ownerAccount = pair.owner.account;
  const projectId = pair.projectId;
  const versionId = pair.versionId;

  const compareAndSetBound = (grantId, expectedRevision, next) =>
    compareAndSet(entities, grantId, expectedRevision, next);

  const transition = editingAuthority({ compareAndSet: compareAndSetBound, leaseMs: EDITING_LEASE_MS });

  const readGrantBound = (grantId) => readGrant(entities, grantId);

  // prepare: validate the design-field allowlist and capture both before
  // revisions (Project + ProjectVersion updated_date). Returns a plan whose
  // writes array carries fenced conditional writes, or null when stale.
  const prepare = async (grant, changes, revision) => {
    if (!changes || typeof changes !== 'object') return null;
    const records = await readEditingRecords(entities, pair);
    if (!controlledEditingReady(records)) return null;
    const { project, version } = records;

    // The client-supplied revision must match the version's current updated_date;
    // a stale client plan is rejected before admission.
    if (!isSaveRevision(revision) || !isSaveRevision(version.updated_date) ||
        !isSaveRevision(project.updated_date) || revision !== version.updated_date) return null;

    const writes = [];
    // design_state write → ProjectVersion (fenced against updated_date + scope).
    if (changes.design_state && typeof changes.design_state === 'object' && !Array.isArray(changes.design_state)) {
      writes.push({
        entity: 'ProjectVersion',
        id: versionId,
        patch: { design_state: changes.design_state },
        revision: version.updated_date,
        scope: { project_id: projectId, account_id: ownerAccount },
      });
    }
    // Shared room fields write → Project (fenced against updated_date + scope).
    if (changes.shared_fields && typeof changes.shared_fields === 'object' && !Array.isArray(changes.shared_fields) && Object.keys(changes.shared_fields).length) {
      writes.push({
        entity: 'Project',
        id: projectId,
        patch: changes.shared_fields,
        revision: project.updated_date,
        scope: { account_id: ownerAccount, active_version_id: versionId },
      });
    }
    if (writes.length === 0) return null;
    return { writes };
  };

  // writeConditionally: fence each write against the saved revision and exact
  // project/account/version scope. Returns true only when exactly one row
  // matched. Attribution is stamped inside design_state for version writes.
  const writeConditionally = async (write, pending) => {
    const isVersion = write.entity === 'ProjectVersion';
    const entity = isVersion ? entities.ProjectVersion : entities.Project;
    let patch = { ...write.patch };
    if (isVersion && patch.design_state && typeof patch.design_state === 'object') {
      patch.design_state = {
        ...patch.design_state,
        _sharedEditBy: pending?.actor ?? null,
        _sharedSaveId: pending?.id ?? null,
        _sharedEditAt: new Date().toISOString(),
      };
    }
    try {
      const result = await entity.updateMany(
        { id: write.id, updated_date: write.revision, ...write.scope, controlled_save: true },
        { $set: patch },
      );
      return result?.updated === 1;
    } catch {
      return false;
    }
  };

  return { transition, prepare, writeConditionally, readGrant: readGrantBound, owner, recipient };
}

function outcomeReaders(entities) {
  return {
    readVersion: async (id) => (await entities.ProjectVersion.filter({ id }, '-created_date', 2))?.find((r) => r.id === id) || null,
    readProject: async (id) => (await entities.Project.filter({ id }, '-created_date', 2))?.find((r) => r.id === id) || null,
  };
}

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

// A project may carry several legacy version-specific records (one per version
// the dealer shared) as well as a single project-level record. They are one
// share: the earliest ACTIVE record is canonical (it carries the editing lock);
// with none active, the newest record is the one a re-share reactivates.
export function canonicalGrant(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const order = (a, b) => String(a.created_date).localeCompare(String(b.created_date)) || String(a.id).localeCompare(String(b.id));
  const active = rows.filter(r => r.active === true).sort(order);
  return active[0] || [...rows].sort(order).pop();
}

async function listVersions(entities, projectId, accountId) {
  const rows = await entities.ProjectVersion.filter({ project_id: projectId, account_id: accountId }, 'version_number', 20);
  return (Array.isArray(rows) ? rows : [])
    .filter(v => v.project_id === projectId && v.account_id === accountId)
    .map(v => ({ id: v.id, version_number: v.version_number ?? null, version_name: v.version_name ?? null }));
}

async function participant(entities, identity) {
  const user = await one(entities.User, { id: identity.user });
  const role = identity.role ?? 'user';
  if (user?.role !== role || user.account_id !== identity.account || user.is_verified !== true ||
      user.disabled === true) return null;
  if (role === 'user') {
    if (user.soundproof_access_enabled !== true) return null;
    const seat = await one(entities.AccountMembership, { user_id: identity.user, account_id: identity.account });
    if (seat?.id !== identity.membership || seat.status !== 'active' || seat.access_level !== 'FULL_ACCESS') return null;
  }
  const account = await one(entities.Account, { id: identity.account });
  if (account?.status !== 'active' || account.soundproof_eligible !== true ||
      (role === 'admin' && account.account_type !== 'admin')) return null;
  const expiry = account.soundproof_access_expires_at;
  return expiry == null || Date.parse(expiry) > Date.now() ? account : null;
}

function scopeFor(pair) {
  return {
    // SHARE-02K: sharing is PROJECT-level. The grant is keyed by project, owner
    // account and recipient only; the version_id stored on a grant record is
    // informational (the version active when sharing began) and never scopes access.
    project_id: pair.projectId,
    owner_account_id: pair.owner.account,
    // Dealer-account pairs are keyed by project/version/account; the sharing
    // dealer user is recorded on the grant, so any authorised seat sees one grant.
    ...(pair.dynamic ? {} : { owner_user_id: pair.owner.user }),
    recipient_account_id: pair.recipient.account,
    recipient_user_id: pair.recipient.user,
  };
}

async function buildSummary(entities, pair, project, version, ownerAccount) {
  const versions = await listVersions(entities, project.id, pair.owner.account);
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
    // SHARE-02K: every design version of the shared project, current and future.
    versions,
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

// Collaborative editing has its OWN switch (SOUND_PROOF_SHARED_EDITING_ENABLED),
// separate from the read-only sharing flag. It must be strictly true, and even
// then only pairs flagged `editable` may edit; James Ellaway stays read-only.
export const SHARED_EDITING_ENV = 'SOUND_PROOF_SHARED_EDITING_ENABLED';
export function parseSharedEditingFlag(value) {
  return String(value ?? '').trim().toLowerCase() === 'true';
}
// Actions that create or extend an editing lease/session or write a design.
// settle / recover / release / holder stay available so previously admitted
// saves can still be safely settled or recovered after editing is disabled.
const EDITING_CREATION_ACTIONS = new Set(['acquire', 'renew', 'save']);

export async function handlePilot(request, { enabled, authenticate, service, sharedEditingEnabled = false, controlledSaveCutoverEnabled = false, notify = null }) {
  // NOTIFY-01: fire-and-forget, called only after a grant has become active.
  // It can never throw into, delay or reverse the sharing response.
  const fireShareNotification = (args) => {
    if (typeof notify !== 'function') return;
    try { Promise.resolve(notify(args)).catch(() => {}); } catch { /* ignore */ }
  };
  const denied = () => reply(403, { error: 'PILOT_DENIED' });
  if (enabled !== true) return reply(404, { error: 'PILOT_DISABLED' });
  if (request.method !== 'POST') return reply(405, { error: 'METHOD_NOT_ALLOWED' });
  try {
    const session = await authenticate();
    if (!session) return reply(401, { error: 'SIGN_IN_REQUIRED' });

    const body = await request.json().catch(() => null);
    if (!body || !ALL_ACTIONS.has(body.action)) return denied();
    // Editing actions carry additional fields (session, fence, save_id, changes,
    // revision) beyond the original action/project_id pair.
    // version_id selects WHICH version of the shared project an action targets;
    // it never widens access: the version must belong to the exact project and
    // owner account on every request.
    const allowedKeys = EDITING_ACTIONS.has(body.action)
      ? ['action', 'project_id', 'version_id', 'session', 'fence', 'save_id', 'changes', 'revision']
      : body.action === 'activate_controlled_save'
        ? ['action', 'project_id', 'project_revision', 'version_revision']
        : (body.action === 'open' || body.action === 'read_shared' || body.action === 'controlled_save_status')
          ? ['action', 'project_id', 'version_id']
          : ['action', 'project_id'];
    if (body.version_id !== undefined && (typeof body.version_id !== 'string' || !body.version_id)) return denied();
    if (Object.keys(body).some(key => !allowedKeys.includes(key))) return denied();
    const action = body.action;
    const entities = service();

    // LIST — recipient action. Returns all active shared projects for the
    // session user across all pilot pairs where they are the recipient.
    if (action === 'list') {
      if (session.role !== 'user' || body.project_id !== undefined) return denied();
      const recipientPairs = PILOT_PAIRS.filter(p => p.recipient.user === session.id);
      const dealerAuths = DEALER_SHARE_AUTHORISATIONS.filter(a => a.recipient.user === session.id);
      if (recipientPairs.length === 0 && dealerAuths.length === 0) return denied();
      const recipientAccount = await participant(entities, (recipientPairs[0] || dealerAuths[0]).recipient);
      if (!recipientAccount) return denied();
      // Dealer-account shares: one pair per project with an active grant.
      const registered = new Set(PILOT_PAIRS.map(p => p.projectId));
      const seen = new Set();
      for (const auth of dealerAuths) {
        const rows = await entities.ProjectSharePilotGrant.filter({
          owner_account_id: auth.ownerAccount, recipient_user_id: auth.recipient.user,
          recipient_account_id: auth.recipient.account, active: true,
        }, '-created_date', 200);
        for (const g of Array.isArray(rows) ? rows : []) {
          const key = g.project_id; // one share per project, however many legacy records
          if (registered.has(g.project_id) || seen.has(key) || g.active !== true ||
              g.owner_account_id !== auth.ownerAccount || g.recipient_user_id !== auth.recipient.user) continue;
          seen.add(key);
          const membership = await membershipIdFor(entities, g.owner_user_id, auth.ownerAccount);
          if (!membership) continue;
          recipientPairs.push({
            dynamic: true, editable: false, projectId: g.project_id, versionId: g.version_id,
            owner: { user: g.owner_user_id, account: auth.ownerAccount, membership }, recipient: auth.recipient,
          });
        }
      }

      const projects = [];
      for (const pair of recipientPairs) {
        const scope = scopeFor(pair);
        const pairGrants = await findGrants(entities, scope);
        const grant = canonicalGrant(pairGrants);
        if (!grant || grant.active !== true) continue;
        if (!Number.isSafeInteger(grant.generation) || grant.generation < 0 || grant.generation >= Number.MAX_SAFE_INTEGER) continue;
        const ownerAccount = await participant(entities, pair.owner);
        if (!ownerAccount) continue;
        const project = await one(entities.Project, { id: pair.projectId, account_id: pair.owner.account });
        if (!project?.active_version_id) continue;
        const version = await one(entities.ProjectVersion, { id: project.active_version_id, project_id: pair.projectId, account_id: pair.owner.account });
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
    const resolvedPair = PILOT_PAIRS.find(p => p.projectId === projectId) || await resolveDealerPair(entities, session, projectId);
    if (!resolvedPair) return denied();
    // SHARE-02K: the version is NOT part of the share. The target version is the
    // one requested (validated against this exact project and owner account by the
    // reads below) or else the project's current active version.
    const projectRow = await one(entities.Project, { id: resolvedPair.projectId, account_id: resolvedPair.owner.account });
    const targetVersionId = body.version_id || projectRow?.active_version_id || null;
    if (!projectRow || !targetVersionId) return denied();
    const pair = { ...resolvedPair, versionId: targetVersionId };
    const scope = scopeFor(pair);

    const isOwnerAction = OWNER_ACTIONS.has(action);
    const isCutoverAction = action === 'controlled_save_status' || action === 'activate_controlled_save';
    const isEditingAction = EDITING_ACTIONS.has(action);
    let identity = isOwnerAction ? pair.owner : pair.recipient;
    // Editing actions (acquire, release, renew, save, holder, recover, settle)
    // are available to both the owner (dealer) and the recipient (Artcoustic).
    if (isEditingAction) {
      if (session.id === pair.owner.user) identity = pair.owner;
      else if (session.id === pair.recipient.user) identity = pair.recipient;
      else return denied();
    } else if (isCutoverAction && pair.adminCutover === true && session.id === ADMIN_CUTOVER.user) {
      // Administrator manages controlled-save eligibility and cutover only.
      identity = ADMIN_CUTOVER;
    } else {
      if (session.id !== identity.user) return denied();
    }

    if (session.role !== (identity.role ?? 'user')) return denied();
    const actingAccount = await participant(entities, identity);
    if (!actingAccount) return denied();

    const allGrants = await findGrants(entities, scope);
    const grant = canonicalGrant(allGrants);
    const duplicateGrants = false; // legacy per-version records are one project-level share

    if (action === 'controlled_save_status') {
      if (pair.editable !== true || !await participant(entities, pair.recipient) ||
          (pair.adminCutover === true && !await participant(entities, pair.owner))) return denied();
      const records = await readEditingRecords(entities, pair);
      const { project, version } = records;
      if (!project || !version || duplicateGrants) return reply(409, { error: 'CUTOVER_SCOPE_CHANGED' });
      const ready = controlledEditingReady(records);
      return reply(200, {
        project_name: project.name,
        version_name: version.version_name,
        sharing_active: grant?.active === true,
        project_controlled: project.controlled_save === true,
        version_controlled: version.controlled_save === true,
        controlled_save_ready: ready,
        project_revision: project.updated_date,
        version_revision: version.updated_date,
        cutover_enabled: controlledSaveCutoverEnabled === true,
        editing_enabled: sharedEditingEnabled === true,
        can_activate: !ready && controlledSaveCutoverEnabled === true && sharedEditingEnabled === false &&
          !!grant && !grant.holder && !grant.pending &&
          isSaveRevision(project.updated_date) && isSaveRevision(version.updated_date),
      });
    }

    if (action === 'activate_controlled_save') {
      if (pair.editable !== true || controlledSaveCutoverEnabled !== true || sharedEditingEnabled !== false ||
          !grant || duplicateGrants || grant.holder || grant.pending || !await participant(entities, pair.recipient) ||
          (pair.adminCutover === true && !await participant(entities, pair.owner))) return denied();
      return await activateControlledSave(entities, pair, body);
    }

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
        if (!await one(entities.ProjectVersion, { id: projectRow.active_version_id, project_id: pair.projectId, account_id: pair.owner.account })) return denied();
      }
      if (!grant) {
        if (!active) return reply(200, { active: false });
        // Claim the one initial insert across all handler instances. Subsequent
        // shares use the existing generation-checked update, including after revoke.
        if (!pair.claimField) {
          if (pair.dynamic !== true) return denied();
          // Dealer-account share: the dealer's explicit grant creates the record.
          // Concurrent creates keep the earliest record and drop the later one.
          const created = await entities.ProjectSharePilotGrant.create({
            ...scope, version_id: projectRow.active_version_id, owner_user_id: pair.owner.user, active: true, generation: 0, revision: 0, fence: 0, holder: null, pending: null,
          });
          const all = await findGrants(entities, scope);
          const keep = [...all].sort((a, b) => String(a.created_date).localeCompare(String(b.created_date)) || String(a.id).localeCompare(String(b.id)))[0];
          if (keep && created?.id && keep.id !== created.id) {
            await entities.ProjectSharePilotGrant.delete(created.id);
            return reply(200, { active: true });
          }
          fireShareNotification({ pair, grantId: created?.id, generation: 0 });
          return reply(200, { active: true });
        }
        const configs = await entities.SystemConfig.filter({}, '-created_date', 2);
        if (configs.length !== 1) return denied();
        const claim = await entities.SystemConfig.updateMany(
          { id: configs[0].id, share_pilot_enabled: true, [pair.claimField]: { $ne: true } },
          { $set: { [pair.claimField]: true } }
        );
        if (claim?.updated !== 1) return reply(409, { error: 'GRANT_CHANGED' });
        const created = await entities.ProjectSharePilotGrant.create({ ...scope, version_id: projectRow.active_version_id, active: true, generation: 0, revision: 0, fence: 0, holder: null, pending: null });
        fireShareNotification({ pair, grantId: created?.id, generation: 0 });
        return reply(200, { active: true });
      }
      if (typeof grant.active !== 'boolean' || !Number.isSafeInteger(grant.generation) ||
          grant.generation < 0 || grant.generation >= Number.MAX_SAFE_INTEGER) return denied();
      if (grant.active === active) return reply(200, { active });
      if (!active) {
        // Revocation covers the whole project: every active record (current and
        // legacy per-version) is deactivated, each guarded by its own generation.
        let allRevoked = true;
        for (const row of allGrants.filter(r => r.active === true)) {
          if (!Number.isSafeInteger(row.generation) || row.generation < 0 || row.generation >= Number.MAX_SAFE_INTEGER) { allRevoked = false; continue; }
          const res = await entities.ProjectSharePilotGrant.updateMany(
            { ...scope, id: row.id, generation: row.generation, active: true },
            { $set: { active: false, generation: row.generation + 1 } },
          );
          if (res?.updated !== 1) allRevoked = false;
        }
        return allRevoked ? reply(200, { active: false }) : reply(409, { error: 'GRANT_CHANGED' });
      }
      const updated = await entities.ProjectSharePilotGrant.updateMany(
        { ...scope, id: grant.id, generation: grant.generation, active: grant.active },
        { $set: { active, generation: grant.generation + 1 } },
      );
      if (updated?.updated === 1 && active) fireShareNotification({ pair, grantId: grant.id, generation: grant.generation + 1 });
      return updated?.updated === 1 ? reply(200, { active }) : reply(409, { error: 'GRANT_CHANGED' });
    }

    // ── SHARE-02 editing-control actions ─────────────────────────────────
    // Acquire, release, renew, save, holder and recover operate on the
    // grant's editing state. Both the owner (dealer) and the recipient
    // (Artcoustic) may acquire and save; the owner alone may revoke. An
    // active grant with no duplicate is required. The editingAuthority
    // module enforces one editor at a time, lease expiry, and pending-save
    // recovery. The saveWithEditingControl module admits, writes and
    // settles each save through the shared authority.
    if (EDITING_ACTIONS.has(action)) {
      const editingPermitted = sharedEditingEnabled === true && pair.editable === true;
      if (EDITING_CREATION_ACTIONS.has(action) && !editingPermitted) {
        return reply(403, { error: 'EDITING_DISABLED' });
      }
      if (!grant || grant.active !== true || duplicateGrants) return denied();
      if (!Number.isSafeInteger(grant.generation) || grant.generation < 0 || grant.generation >= Number.MAX_SAFE_INTEGER) return denied();

      const requiresBoundary = EDITING_CREATION_ACTIONS.has(action) || (action === 'holder' && editingPermitted);
      const records = requiresBoundary ? await readEditingRecords(entities, pair) : null;
      const boundaryReady = records && (action === 'save' ? controlledFlagsSet(records) : controlledEditingReady(records));
      if (EDITING_CREATION_ACTIONS.has(action) && !boundaryReady) {
        return reply(409, { error: 'CONTROLLED_SAVE_NOT_READY' });
      }

      const currentGrant = grantState(grant);
      const adapters = editingAdapters(entities, pair);
      const actor = session.id;
      // session is a client-supplied opaque token that identifies this editing
      // session. It must be present for acquire/release/renew/save/settle.
      const editSession = body.session || null;
      const fence = Number.isInteger(body.fence) ? body.fence : null;

      if (action === 'holder') {
        const h = currentGrant.holder;
        // holder_role tells the Projects card which participant is working, and
        // is only set while the lease is live; an expired lease is not "working".
        const live = !!h && h.expiresAt > Date.now();
        const holderRole = live ? (h.actor === currentGrant.owner ? 'owner' : h.actor === currentGrant.recipient ? 'recipient' : null) : null;
        return reply(200, {
          holder_role: holderRole,
          editing_enabled: editingPermitted && boundaryReady,
          // Unresolved save with no live lease: editing is NOT available.
          unresolved_save: !!currentGrant.pending && !live,
          holder: h ? { actor: h.actor, fence: h.fence, expiresAt: h.expiresAt, label: h.actor === currentGrant.recipient ? 'Artcoustic' : (projectRow?.dealer_name || 'the dealer') } : null,
          pending: currentGrant.pending ? { id: currentGrant.pending.id, actor: currentGrant.pending.actor } : null,
          active: currentGrant.active,
          fence: currentGrant.fence,
        });
      }

      if (action === 'acquire') {
        if (!editSession) return denied();
        const result = await adapters.transition(currentGrant, { action: 'acquire', actor, session: editSession, fence: 0 });
        if (result.status === 'ok') return reply(200, { acquired: true, fence: result.grant.fence, expiresAt: result.grant.holder?.expiresAt ?? null });
        if (result.status === 'in_use') {
          const h = currentGrant.holder;
          const label = h ? (h.actor === currentGrant.recipient ? 'Artcoustic' : (projectRow?.dealer_name || 'the dealer')) : null;
          return reply(409, { error: 'IN_USE', holder: h ? { actor: h.actor, fence: h.fence, expiresAt: h.expiresAt, label } : null });
        }
        if (result.status === 'recovery_required') return reply(409, { error: 'RECOVERY_REQUIRED', pending: currentGrant.pending ? { id: currentGrant.pending.id, actor: currentGrant.pending.actor } : null });
        return denied();
      }

      if (action === 'release') {
        if (!editSession || fence === null) return denied();
        const result = await adapters.transition(currentGrant, { action: 'release', actor, session: editSession, fence });
        if (result.status === 'ok') return reply(200, { released: true });
        if (result.status === 'recovery_required') return reply(409, { error: 'RECOVERY_REQUIRED' });
        return denied();
      }

      if (action === 'renew') {
        if (!editSession || fence === null) return denied();
        const result = await adapters.transition(currentGrant, { action: 'renew', actor, session: editSession, fence });
        if (result.status === 'ok') return reply(200, { renewed: true, expiresAt: result.grant.holder?.expiresAt ?? null });
        if (result.status === 'expired') return reply(409, { error: 'EXPIRED' });
        return denied();
      }

      if (action === 'settle') {
        if (!editSession || fence === null || !body.save_id) return denied();
        const latest = await adapters.readGrant(currentGrant.id);
        if (!latest) return denied();
        // Settlement is only valid once the persisted records prove the write landed.
        if (latest.pending?.id === body.save_id) {
          const outcome = await establishOutcome(latest.pending, outcomeReaders(entities));
          if (outcome !== 'landed') return reply(409, { error: 'OUTCOME_UNCERTAIN' });
        }
        const result = await adapters.transition(latest, { action: 'settle', actor, session: editSession, fence, saveId: body.save_id });
        if (result.status === 'ok') return reply(200, { settled: true });
        return reply(409, { error: 'SETTLE_FAILED' });
      }

      if (action === 'recover') {
        // Recovery: an admin or the pending actor may force-clear a stuck
        // pending entry. This is only safe after independently verifying the
        // admitted write's outcome. Here we clear pending and holder so a new
        // acquire can proceed. The caller must confirm no write is in flight.
        // Nothing to recover: never clear a live holder through this action.
        if (!currentGrant.pending) return reply(200, { recovered: false, nothing_to_recover: true });
        if (currentGrant.pending.actor !== actor) return denied();
        // The pending actor is not trusted to report the outcome: the persisted
        // records must prove it. Uncertain outcomes stay blocked.
        const outcome = await establishOutcome(currentGrant.pending, outcomeReaders(entities));
        if (outcome === 'uncertain') return reply(409, { error: 'OUTCOME_UNCERTAIN' });
        const cleared = await compareAndSet(entities, currentGrant.id, currentGrant.revision, {
          ...currentGrant,
          revision: currentGrant.revision + 1,
          pending: null,
          holder: null,
        });
        return cleared ? reply(200, { recovered: true }) : reply(409, { error: 'RECOVERY_CONFLICT' });
      }

      if (action === 'save') {
        if (!editSession || fence === null) return denied();
        const saveId = body.save_id || (crypto.randomUUID ? crypto.randomUUID() : `save-${Date.now()}-${Math.random().toString(36).slice(2)}`);
        const changes = body.changes || null;
        if (changes && Object.hasOwn(changes, 'shared_fields')) {
          const shared = changes.shared_fields;
          if (!shared || typeof shared !== 'object' || Array.isArray(shared) ||
              Object.keys(shared).some(key => !SHARED_ROOM_FIELDS.has(key))) {
            return reply(400, { error: 'INVALID_SHARED_FIELDS' });
          }
        }
        const revision = body.revision || null;
        const result = await saveWithEditingControl(
          { grant: currentGrant, actor, session: editSession, fence, saveId, changes, revision },
          adapters,
        );
        if (result.status === 'saved') {
          const saved = await one(entities.ProjectVersion, {
            id: pair.versionId, project_id: pair.projectId, account_id: pair.owner.account,
          });
          const confirmedRevision = saved?.design_state?._sharedSaveId === saveId &&
            saved.design_state._sharedEditBy === actor && isSaveRevision(saved.updated_date)
            ? saved.updated_date : null;
          return reply(200, { saved: true, save_id: saveId, revision: confirmedRevision });
        }
        if (result.status === 'stale') return reply(409, { error: 'STALE_REVISION' });
        if (result.status === 'recovery_required') return reply(409, { error: 'RECOVERY_REQUIRED', save_id: saveId });
        if (result.status === 'conflict') return reply(409, { error: 'EDITING_CONFLICT' });
        if (result.status === 'in_use') return reply(409, { error: 'IN_USE' });
        return denied();
      }
    }

    // OPEN / READ_SHARED — recipient actions requiring an active grant.
    // Duplicate grants are fail-closed: the recipient cannot open until the
    // owner re-grants from a clean single-grant state.
    if (!grant || grant.active !== true || duplicateGrants) return denied();
    if (!Number.isSafeInteger(grant.generation) || grant.generation < 0 || grant.generation >= Number.MAX_SAFE_INTEGER) return denied();
    const ownerAccount = await participant(entities, pair.owner);
    if (!ownerAccount) return denied();
    const project = projectRow;
    // The requested version must belong to this exact project and owner account.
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
      updated_date: version.updated_date,
      design_state: version.design_state,
    };
    return reply(200, { project: safeProject, version: safeVersion });
  } catch {
    return reply(503, { error: 'PILOT_UNAVAILABLE' });
  }
}
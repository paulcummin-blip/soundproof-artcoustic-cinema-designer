import { projectDesign } from './design.js';
import { grantState, compareAndSet, readGrant, staleAuthorityReset } from '../../shared/editingGrantStore.js';
import {
  PILOT_PAIRS, one, findGrants, canonicalGrant, firstDealerAuthority,
  membershipIdFor, authorityReads, projectForPair, resolveProjectPair, participant, scopeFor, registeredRecipientPairs,
  explicitGrantStamp, explicitRecipientGrants, isExplicitGrant, storedPairForGrant,
} from '../../shared/sharedProjectAuthority.js';
import { editingAuthority } from './editingAuthority.mjs';
import { saveWithEditingControl } from './saveWithEditingControl.mjs';
import { resolvesSelection } from '../../shared/publicationSelectionIdentity.js';
import { establishOutcome } from './pendingOutcome.mjs';
import { DOCUMENT_WRITE, DOCUMENT_WRITE_ENTITIES, ENGINEERING_WRITE_ENTITIES } from '../../shared/engineeringWriteOutcome.mjs';
import { quarantineAndRelease } from '../../shared/engineeringCacheQuarantine.js';
import { isCacheReceiptPlan, reconcileExpiredCacheGrant } from '../../shared/reconcileExpiredCacheReceipts.js';
import { settleLandedPendingCacheWrite } from '../../shared/settleLandedPendingCacheWrite.js';
import { annotateTransition, buildPilotDiagnostic, safeErrorName, shouldRecord, upstreamFailure } from '../../shared/sharePilotDiagnostics.js';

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
// the dealer owner. Earlier view-only shares require explicit commercial consent.
const ADMIN_CUTOVER = { user: '6a1166c68ddc81e5ea2cdf6c', account: '6a2690efdfb8492ee7facc01', role: 'admin' };

// PILOT_PAIRS, the Artcoustic recipient, pair resolution, participant and grant
// helpers live in shared/sharedProjectAuthority.js (SHARE-02Q1).

const OWNER_ACTIONS = new Set(['grant', 'revoke', 'status', 'designer_status', 'controlled_save_status', 'activate_controlled_save']);
const RECIPIENT_ACTIONS = new Set(['list', 'open', 'read_shared', 'read_project_report']);
const EDITING_ACTIONS = new Set(['acquire', 'release', 'renew', 'save', 'holder', 'recover', 'settle']);
const ALL_ACTIONS = new Set([...OWNER_ACTIONS, ...RECIPIENT_ACTIONS, ...EDITING_ACTIONS]);

// Allow the observed 15-second upstream cooldown within a normal renewal window.
const EDITING_LEASE_MS = 45_000;

// ── SHARE-02 editing-control adapters ──────────────────────────────────────
// The editingAuthority and saveWithEditingControl modules are pure logic; the
// server supplies the persistence adapters below. All conditional writes use a
// single-record conditional updateMany whose query names the grant id and the
// expected revision, which the platform rechecks at write time.

// grantState, compareAndSet and readGrant live in shared/editingGrantStore.js
// (SHARE-02Q2) so publishEngineering uses the same adapters.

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

async function readEditingRecords(entities, pair, resolvedProject = null) {
  const projectScope = { id: pair.projectId, account_id: pair.owner.account, active_version_id: pair.versionId };
  const versionScope = { id: pair.versionId, project_id: pair.projectId, account_id: pair.owner.account };
  const [project, version] = await Promise.all([
    resolvedProject && Object.entries(projectScope).every(([key, value]) => resolvedProject[key] === value)
      ? resolvedProject : one(entities.Project, projectScope),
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

// STEP-2: a stored share has no administrator cutover. Its first acquire sets the
// same controlled-save boundary (the existing cutover, unchanged) and revocation
// lifts it, so the originating dealer's ordinary saves resume once sharing ends.
// Opening needs an active grant, no live holder and no unresolved admitted save.
function storedBoundaryCanOpen(grant, { project, version }) {
  const live = grant?.holder && grant.holder.expiresAt > Date.now();
  return grant?.active === true && !live && !grant.pending && !!project && !!version &&
    isSaveRevision(project.updated_date) && isSaveRevision(version.updated_date);
}

async function ensureStoredBoundary(entities, pair, records) {
  await activateControlledSave(entities, pair, {
    project_revision: records.project.updated_date, version_revision: records.version.updated_date,
  });
  return readEditingRecords(entities, pair);
}

async function liftStoredBoundary(entities, pair, rows) {
  if (rows.some(r => r.active === true || r.pending)) return false;
  try {
    await entities.Project.updateMany(
      { id: pair.projectId, account_id: pair.owner.account, controlled_save: true }, { $set: { controlled_save: false } });
    await entities.ProjectVersion.updateMany(
      { project_id: pair.projectId, account_id: pair.owner.account, controlled_save: true }, { $set: { controlled_save: false } });
    return true;
  } catch {
    return false;
  }
}

function editingAdapters(entities, pair) {
  const owner = pair.owner.user;
  const recipient = pair.recipient.user;
  const ownerAccount = pair.owner.account;
  const projectId = pair.projectId;
  const versionId = pair.versionId;

  const compareAndSetBound = (grantId, expectedRevision, next) =>
    compareAndSet(entities, grantId, expectedRevision, next, next.active);

  const transition = editingAuthority({ compareAndSet: compareAndSetBound, leaseMs: EDITING_LEASE_MS });

  // The acting dealer seat is the owner side of the lease on every read, so a
  // second seat of the originating dealer settles its own save.
  const readGrantBound = async (grantId) => {
    const current = await readGrant(entities, grantId);
    return current ? { ...current, owner: pair.owner.user } : current;
  };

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
    readCache: async (projectId, versionId) => (await entities.ProjectAnalysisCache.filter({ project_id: projectId, version_id: versionId }, '-updated_date', 1))?.[0] || null,
    // SHARE-02Q4A: verify an admitted engineering cache write from stored records.
    readEngineeringRecords: async (entity, query) => ((DOCUMENT_WRITE_ENTITIES.includes(entity) || ENGINEERING_WRITE_ENTITIES.includes(entity)) ? await entities[entity].filter(query, '-updated_date', 100) : []),
  };
}

const reply = (status, data, headers = {}) => Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store', ...headers } });

// These stages use app service-role entity reads. A throttle on authentication
// or an editing transition does not establish that it shares the read limit.
const SERVICE_READ_STAGES = new Set([
  'pilot_configuration', 'list_recipient_participant', 'pair_resolution',
  'project_scope', 'acting_participant', 'grant_lookup', 'owner_participant',
  'version_scope', 'grant_generation_recheck',
]);
function unavailable(ctx, error) {
  if (ctx.upstream?.upstream_status !== 429) return reply(503, { error });
  const retryAfter = ctx.upstream.retry_after;
  return reply(503, {
    error, rate_limited: true,
    ...(retryAfter != null ? { retry_after: retryAfter } : {}),
    ...(SERVICE_READ_STAGES.has(ctx.stage) ? { rate_limit_scope: 'project_share_reads' } : {}),
    ...(ctx.action === 'save' && SERVICE_READ_STAGES.has(ctx.stage) ? { write_not_started: true } : {}),
  }, retryAfter != null ? { 'Retry-After': retryAfter } : {});
}

export { canonicalGrant };

async function listVersions(entities, projectId, accountId, library = false) {
  const rows = await entities.ProjectVersion.filter({ project_id: projectId, account_id: accountId }, 'version_number', 20);
  if (library && !Array.isArray(rows) && !Array.isArray(rows?.items)) throw new Error('Version list unavailable');
  const versions = Array.isArray(rows) ? rows : rows?.items || [];
  return versions
    .filter(v => v.project_id === projectId && v.account_id === accountId)
    .map(v => ({ id: v.id, version_number: v.version_number ?? null, version_name: v.version_name ?? null,
      ...(library ? { project_id: projectId, published_fingerprint: v.published_fingerprint ?? null,
        controlled_save: v.controlled_save === true, created_date: v.created_date, updated_date: v.updated_date } : {}) }));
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
// then only pairs with verified editing authority may edit.
export const SHARED_EDITING_ENV = 'SOUND_PROOF_SHARED_EDITING_ENABLED';
export function parseSharedEditingFlag(value) {
  return String(value ?? '').trim().toLowerCase() === 'true';
}
// Actions that create or extend an editing lease/session or write a design.
// settle / recover / release / holder stay available so previously admitted
// saves can still be safely settled or recovered after editing is disabled.
const EDITING_CREATION_ACTIONS = new Set(['acquire', 'renew', 'save']);

// HEALTH-13A: public responses stay generic; when a request fails, one bounded
// diagnostic naming the first failed stage is handed to the optional `diagnose`
// callback. It runs after the response is decided and can never alter or delay it.
export async function handlePilot(request, options) {
  const ctx = { stage: 'start' };
  const response = await handlePilotCore(request, options, ctx);
  // A proven recovery of a pending write is reported to the optional callback, which
  // marks the matching open incident as recovered. Routine successes are never reported.
  if (typeof options?.onRecovery === 'function' && response.status === 200 && ctx.recovered === true) {
    try {
      Promise.resolve(options.onRecovery(buildPilotDiagnostic(ctx, 200, null))).catch(() => {});
    } catch { /* diagnostics must never affect the response */ }
  }
  if (typeof options?.diagnose === 'function' && response.status >= 400) {
    try {
      const data = await response.clone().json().catch(() => null);
      if (shouldRecord(response.status, data?.error)) {
        const diagnostic = buildPilotDiagnostic(ctx, response.status, data?.error);
        Promise.resolve(options.diagnose(diagnostic)).catch(() => {});
      }
    } catch { /* diagnostics must never affect the response */ }
  }
  return response;
}

async function handlePilotCore(request, { enabled, pilotConfiguration, authenticate, service, sharedEditingEnabled = false, controlledSaveCutoverEnabled = false, notify = null }, ctx) {
  // NOTIFY-01: fire-and-forget, called only after a grant has become active.
  // It can never throw into, delay or reverse the sharing response.
  const fireShareNotification = (args) => {
    if (typeof notify !== 'function') return;
    try { Promise.resolve(notify(args)).catch(() => {}); } catch { /* ignore */ }
  };
  const denied = () => reply(403, { error: 'PILOT_DENIED' });
  const configurationUnavailable = pilotConfiguration?.status === 'unavailable';
  if (enabled !== true && !configurationUnavailable) return reply(404, { error: 'PILOT_DISABLED' });
  if (request.method !== 'POST') return reply(405, { error: 'METHOD_NOT_ALLOWED' });
  try {
    ctx.stage = 'authenticate';
    const session = await authenticate();
    if (!session) return reply(401, { error: 'SIGN_IN_REQUIRED' });
    ctx.account_id = session.account_id;
    ctx.user_id = session.id;

    ctx.stage = 'request_validation';
    const body = await request.json().catch(() => null);
    if (body && typeof body.action === 'string') ctx.action = body.action;
    if (body && typeof body.correlation_id === 'string') ctx.correlation_id = body.correlation_id;
    if (body && typeof body.project_id === 'string') ctx.project_id = body.project_id;
    if (!body || !ALL_ACTIONS.has(body.action)) return denied();
    // Editing actions carry additional fields (session, fence, save_id, changes,
    // revision) beyond the original action/project_id pair.
    // version_id selects WHICH version of the shared project an action targets;
    // it never widens access: the version must belong to the exact project and
    // owner account on every request.
    const allowedKeys = EDITING_ACTIONS.has(body.action)
      ? ['action', 'project_id', 'version_id', 'session', 'fence', 'save_id', 'changes', 'revision', 'correlation_id']
      : body.action === 'activate_controlled_save'
        ? ['action', 'project_id', 'project_revision', 'version_revision']
        : (body.action === 'open' || body.action === 'read_shared' || body.action === 'read_project_report' || body.action === 'controlled_save_status')
          ? ['action', 'project_id', 'version_id', 'correlation_id']
          : ['action', 'project_id', 'correlation_id'];
    if (body.action === 'read_project_report') allowedKeys.push('library');
    if (body.library !== undefined && body.library !== true) return denied();
    if (body.action === 'acquire') allowedKeys.push('owner_entry');
    if (body.owner_entry !== undefined && body.owner_entry !== true) return denied();
    if (body.version_id !== undefined && (typeof body.version_id !== 'string' || !body.version_id)) return denied();
    if (Object.keys(body).some(key => !allowedKeys.includes(key))) return denied();
    // SHARE-02R8: optional diagnostic correlation id (older sessions omit it). It is
    // never used for authorisation, only validated so malformed values are refused.
    if (body.correlation_id !== undefined &&
        (typeof body.correlation_id !== 'string' || !/^[a-zA-Z0-9-]{8,100}$/.test(body.correlation_id))) return denied();
    const action = body.action;
    if (configurationUnavailable) {
      ctx.stage = 'pilot_configuration';
      ctx.dependency = pilotConfiguration.reason;
      ctx.upstream = pilotConfiguration.upstream;
      return unavailable(ctx, 'PILOT_CONFIG_UNAVAILABLE');
    }
    const entities = service();

    // LIST — recipient action. Returns all active shared projects for the
    // session user across all pilot pairs where they are the recipient.
    if (action === 'list') {
      ctx.stage = 'list_scope';
      if (session.role !== 'user' || body.project_id !== undefined) return denied();
      // SHARE-04: visibility is independent of editing eligibility. Every registered
      // share naming this recipient is a candidate; editing stays gated by pair.editable
      // and the editing switch in the actions below. A registered share the dealer has
      // since authorised explicitly resolves through its stored grant, as before.
      const registeredPairs = registeredRecipientPairs(session.id);
      const recipientPairs = registeredPairs.filter(p => p.editable === true);
      const viewOnlyPairs = new Map(registeredPairs.filter(p => p.editable !== true).map(p => [p.projectId, p]));
      // Shares a dealer explicitly granted are stored grants, not listed in code.
      const storedGrants = await explicitRecipientGrants(entities, session);
      if (registeredPairs.length === 0 && storedGrants.length === 0) return denied();
      ctx.stage = 'list_recipient_participant';
      const listReads = authorityReads();
      const storedRecipient = storedGrants[0]
        ? { user: session.id, account: session.account_id, membership: await membershipIdFor(entities, session.id, session.account_id, listReads) }
        : null;
      const recipientAccount = await participant(entities, registeredPairs[0]?.recipient ?? storedRecipient, listReads);
      if (!recipientAccount) return denied();
      const registered = new Set(PILOT_PAIRS.filter(p => p.editable === true).map(p => p.projectId));

      const listed = new Set([...registered, ...recipientPairs.map(p => p.projectId)]);
      for (const g of storedGrants) {
        if (listed.has(g.project_id)) continue;
        listed.add(g.project_id);
        const storedPair = await storedPairForGrant(entities, session, g, listReads);
        if (storedPair) { recipientPairs.push(storedPair); viewOnlyPairs.delete(g.project_id); }
      }
      recipientPairs.push(...viewOnlyPairs.values());

      const projects = [];
      // Display only. No holder identity, session or proof is passed to Designer.
      const availableCards = [];
      const ownerAccounts = new Map();
      for (const pair of recipientPairs) {
        const scope = scopeFor(pair);
        const pairGrants = await findGrants(entities, scope);
        const grant = canonicalGrant(pairGrants);
        if (!grant || grant.active !== true) continue;
        if (!Number.isSafeInteger(grant.generation) || grant.generation < 0 || grant.generation >= Number.MAX_SAFE_INTEGER) continue;
        const ownerKey = JSON.stringify([pair.owner.user, pair.owner.account, pair.owner.membership, pair.owner.role ?? 'user']);
        if (!ownerAccounts.has(ownerKey)) ownerAccounts.set(ownerKey, await participant(entities, pair.owner, listReads));
        const ownerAccount = ownerAccounts.get(ownerKey);
        if (!ownerAccount) continue;
        const project = await one(entities.Project, { id: pair.projectId, account_id: pair.owner.account });
        if (!project?.active_version_id) continue;
        const version = await one(entities.ProjectVersion, { id: project.active_version_id, project_id: pair.projectId, account_id: pair.owner.account });
        if (!version) continue;
        const current = await one(entities.ProjectSharePilotGrant, { ...scope, id: grant.id, generation: grant.generation, active: true });
        if (!current) continue;
        projects.push(await buildSummary(entities, pair, project, version, ownerAccount));
        // We already checked both participants, active version and final grant.
        // Ambiguous, occupied, legacy or pending cards keep their full holder read.
        if (sharedEditingEnabled === true && pair.editable === true &&
            pairGrants.length === 1 && !current.holder && !current.closing_holder &&
            !current.pending && !current.awaiting_selection && controlledEditingReady({project,version}) &&
            (!pair.legacyViewingGrant || isExplicitGrant(current))) availableCards.push(project.id);
      }
      return reply(200, { projects, ...(availableCards.length ? {available_cards:availableCards} : {}) });
    }

    // All other actions require a project_id matching a pilot pair.
    const projectId = body.project_id;
    if (typeof projectId !== 'string' || !projectId) return denied();
    ctx.stage = 'pair_resolution';
    const reads = authorityReads();
    const resolvedPair = await resolveProjectPair(entities, session, projectId, reads);
    if (!resolvedPair) return denied();
    // SHARE-02K: the version is NOT part of the share. The target version is the
    // one requested (validated against this exact project and owner account by the
    // reads below) or else the project's current active version.
    ctx.stage = 'project_scope';
    const projectRow = await projectForPair(entities, resolvedPair, reads);
    const targetVersionId = body.version_id || projectRow?.active_version_id || null;
    if (!projectRow || !targetVersionId) return denied();
    const pair = { ...resolvedPair, versionId: targetVersionId };
    const scope = scopeFor(pair);
    // Monitoring evidence only: the originating dealer account and version this request targets.
    ctx.owner_account_id = pair.owner.account;
    ctx.version_id = targetVersionId;

    ctx.stage = 'identity_check';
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

    ctx.stage = 'session_role';
    if (session.role !== (identity.role ?? 'user')) return denied();
    ctx.stage = 'acting_participant';
    const actingAccount = await participant(entities, identity, reads);
    if (!actingAccount) return denied();

    ctx.stage = 'grant_lookup';
    const allGrants = await findGrants(entities, scope);
    let grant = canonicalGrant(allGrants);
    const needsDealerConsent = pair.legacyViewingGrant === true && grant?.active === true && !isExplicitGrant(grant);
    const duplicateGrants = false; // legacy per-version records are one project-level share

    const closing = grant?.closing_holder?.expiresAt > Date.now() ? grant.closing_holder : null;
    const holderSummary = (h) => ({ actor: h.actor, fence: h.fence, expiresAt: h.expiresAt,
      label: h.actor === pair.recipient.user ? 'Artcoustic' : (projectRow.dealer_name || 'the dealer') });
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
    if (action === 'status' || action === 'designer_status') {
      if (duplicateGrants) return reply(409, { error: 'GRANT_CONFLICT' });
      return reply(200, { active: grant?.active === true && !needsDealerConsent,
        ...(action === 'status' && closing ? { holder_role: closing.actor === pair.recipient.user ? 'recipient' : 'owner' }
          : action === 'status' && (grant?.active === false || needsDealerConsent) && grant.holder?.ownerBeforeShare && grant.holder.expiresAt > Date.now()
            ? { holder_role: 'owner' } : {}),
        // This only skips the redundant holder probe on the existing controlled
        // owner path. Acquire still checks today's grant, both records and lease.
        ...(action === 'designer_status' && grant?.active === true && !needsDealerConsent &&
            sharedEditingEnabled === true && pair.editable === true && projectRow.controlled_save === true
          ? { controlled_entry: true } : {}),
        ...(action === 'designer_status' ? { owner_session: pair.dynamic === true && sharedEditingEnabled === true } : {}) });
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
      if (!grant && active && pair.dynamic) {
        grant = await firstDealerAuthority(entities, pair, projectRow);
        if (!grant) return reply(409, { error: 'GRANT_CHANGED' });
      }
      if (!grant) {
        if (!active) return reply(200, { active: false });
        if (!pair.claimField) return denied();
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
      if (grant.active === active && !(active && needsDealerConsent)) {
        // A revoke repeated after a failed lift retries it; nothing else changes.
        if (!active && pair.stored === true) await liftStoredBoundary(entities, pair, allGrants);
        return reply(200, { active });
      }
      if (!active) {
        // Revocation covers the whole project: every active record (current and
        // legacy per-version) is deactivated, each guarded by its own generation.
        let allRevoked = true;
        for (const row of allGrants.filter(r => r.active === true)) {
          if (!Number.isSafeInteger(row.generation) || row.generation < 0 || row.generation >= Number.MAX_SAFE_INTEGER) { allRevoked = false; continue; }
          const reset = row.holder?.ownerBeforeShare === true ? { guard: { revision: row.revision }, set: {} } : staleAuthorityReset(row);
          // Close consent immediately. The prior client may still display the
          // design until its verified expiry or an acknowledged departure.
          if (pair.dynamic && Number.isInteger(row.revision)) reset.guard.revision = row.revision;
          if (pair.dynamic && row.holder && !row.holder.ownerBeforeShare && row.holder.expiresAt > Date.now()) {
            reset.set.closing_holder = row.holder;
          }
          const res = await entities.ProjectSharePilotGrant.updateMany(
            { ...scope, id: row.id, generation: row.generation, active: true, ...reset.guard },
            { $set: { active: false, generation: row.generation + 1, ...reset.set } },
          );
          if (res?.updated !== 1) allRevoked = false;
        }
        if (allRevoked && pair.stored === true) await liftStoredBoundary(entities, pair, await findGrants(entities, scope));
        return allRevoked ? reply(200, { active: false }) : reply(409, { error: 'GRANT_CHANGED' });
      }
      const reset = grant.holder?.ownerBeforeShare === true
        ? { guard: { revision: grant.revision }, set: {} } : staleAuthorityReset(grant);
      if (pair.dynamic && !Object.hasOwn(grant, 'revision')) {
        // Initialise older grants atomically with dealer consent. A concurrent
        // editing revision or the existing pending-save reset takes precedence.
        reset.guard.revision = { $exists: false };
        reset.set.revision ??= 0;
      }
      const updated = await entities.ProjectSharePilotGrant.updateMany(
        { ...scope, id: grant.id, generation: grant.generation, active: grant.active, ...reset.guard },
        { $set: { active, generation: grant.generation + 1, ...reset.set, ...(pair.dynamic ? explicitGrantStamp(session.id) : {}) } },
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
      ctx.stage = 'editing_gate';
      const eligibleOwner = pair.dynamic === true && session.id === pair.owner.user;
      const openingOwn = eligibleOwner && action === 'acquire' && body.owner_entry === true;
      const continuingOwn = eligibleOwner && grant?.holder?.ownerBeforeShare === true &&
        grant.holder.actor === session.id && ['renew', 'release'].includes(action);
      const ownEntry = openingOwn && (grant?.active !== true || needsDealerConsent);
      const editingPermitted = sharedEditingEnabled === true && (pair.editable === true || ownEntry || continuingOwn);
      if (EDITING_CREATION_ACTIONS.has(action) && !editingPermitted) {
        return reply(403, { error: 'EDITING_DISABLED' });
      }
      ctx.stage = 'editing_grant_state';
      if (ownEntry && !grant && typeof body.session === 'string' && body.session.length > 0) {
        grant = await firstDealerAuthority(entities, pair, projectRow);
        if (!grant) return reply(409, { error: 'GRANT_CHANGED' });
        // A simultaneous first consent may have won. Resolve the stamped
        // pair afresh rather than treating a shared project as ordinary.
        if (grant.active) return reply(409, { error: 'GRANT_CHANGED' });
      }
      if (ownEntry && grant && !Object.hasOwn(grant, 'revision') && !grant.holder && !grant.pending) {
        const initialized = await entities.ProjectSharePilotGrant.updateMany({
          ...scope, id: grant.id, generation: grant.generation, active: grant.active,
          revision: { $exists: false }, holder: Object.hasOwn(grant, 'holder') ? grant.holder : { $exists: false },
          pending: Object.hasOwn(grant, 'pending') ? grant.pending : { $exists: false },
        }, { $set: { revision: 0 } });
        if (initialized?.updated !== 1) return reply(409, { error: 'GRANT_CHANGED' });
        grant = { ...grant, revision: 0 };
      }
      if (closing && (eligibleOwner || grant.active === true)) {
        if (action === 'acquire' && (ownEntry || grant.active)) return reply(409, { error: 'IN_USE', holder: holderSummary(closing) });
        if (action === 'holder') return reply(200, { holder: holderSummary(closing),
          holder_role: closing.actor === pair.recipient.user ? 'recipient' : 'owner',
          editing_enabled: sharedEditingEnabled === true, unresolved_save: !!grant.pending, active: grant.active });
      }
      if (closing && action === 'release' && closing.actor === session.id &&
          closing.session === body.session && closing.fence === body.fence && !grant.pending) {
        const cleared = await entities.ProjectSharePilotGrant.updateMany(
          { ...scope, id: grant.id, generation: grant.generation, revision: grant.revision },
          { $set: { closing_holder: null, revision: grant.revision + 1 } });
        return cleared?.updated === 1 ? reply(200, { released: true }) : reply(409, { error: 'GRANT_CHANGED' });
      }
      if (eligibleOwner && action === 'holder' && (grant?.active === false || needsDealerConsent) &&
          (grant.awaiting_selection === false || grant.holder?.ownerBeforeShare === true || pair.stored)) {
        const held = grant.holder?.ownerBeforeShare && grant.holder.expiresAt > Date.now();
        return reply(200, { holder_role: held ? 'owner' : null, editing_enabled: sharedEditingEnabled === true,
          unresolved_save: !!grant.pending, active: false });
      }
      if (!grant || (grant.active !== true && !ownEntry && !continuingOwn) || duplicateGrants) return denied();
      if (!Number.isSafeInteger(grant.generation) || grant.generation < 0 || grant.generation >= Number.MAX_SAFE_INTEGER) return denied();

      ctx.stage = 'controlled_boundary';
      const occupied = grant.holder?.expiresAt > Date.now();
      const otherSession = occupied && (grant.holder.actor !== session.id || grant.holder.session !== body.session);
      if (action === 'acquire' && otherSession && grant.holder.ownerBeforeShare === true && !grant.pending) {
        return reply(409, { error: 'IN_USE', holder: holderSummary(grant.holder) });
      }
      const ordinaryOwner = ownEntry || continuingOwn || (openingOwn && occupied && grant.holder.ownerBeforeShare === true);
      if (ordinaryOwner && action === 'acquire' && (projectRow.controlled_save === true || grant.pending)) {
        return reply(409, { error: 'RECOVERY_REQUIRED' });
      }
      const requiresBoundary = !ordinaryOwner && (EDITING_CREATION_ACTIONS.has(action) || (action === 'holder' && editingPermitted));
      let records = requiresBoundary ? await readEditingRecords(entities, pair, ['renew', 'holder'].includes(action) ? projectRow : null) : null;
      const openable = pair.stored === true && editingPermitted && !!records && !controlledEditingReady(records) &&
        storedBoundaryCanOpen(grant, records);
      if (action === 'acquire' && openable) records = await ensureStoredBoundary(entities, pair, records);
      const boundaryReady = records && (action === 'save' ? controlledFlagsSet(records) : controlledEditingReady(records));
      if (!ordinaryOwner && EDITING_CREATION_ACTIONS.has(action) && !boundaryReady) {
        return reply(409, { error: 'CONTROLLED_SAVE_NOT_READY' });
      }

      ctx.stage = 'editing_transition';
      // The acting dealer seat is the owner side of the lease; the stored grant names the collaborator.
      const currentGrant = { ...grantState(grant), owner: pair.owner.user };
      const adapters = editingAdapters(entities, pair);
      const actor = session.id;
      // session is a client-supplied opaque token that identifies this editing
      // session. It must be present for acquire/release/renew/save/settle.
      const editSession = body.session || null;
      const fence = Number.isInteger(body.fence) ? body.fence : null;

      const admitted = currentGrant.pending?.plan?.writes;
      // The card can request proof for only the expired actor's exact publication.
      // It cannot confirm the design save that may have queued behind it.
      const pub = admitted?.length === 1 && admitted[0]?.entity === 'EngineeringPublication' &&
        admitted[0].projectId === pair.projectId && admitted[0].versionId === pair.versionId &&
        admitted[0].accountId === pair.owner.account && admitted[0].intent?.report_snapshot_digest &&
        admitted[0].fingerprint && grant.active && !grant.awaiting_selection && !closing &&
        editingPermitted && !needsDealerConsent && !occupied && currentGrant.pending.actor === actor &&
        currentGrant.pending.fence === currentGrant.fence && (!currentGrant.holder ||
          (currentGrant.holder.actor === actor && currentGrant.holder.fence === currentGrant.fence &&
           Number.isFinite(currentGrant.holder.expiresAt) && currentGrant.holder.expiresAt <= Date.now()));
      const header = admitted?.length === 1 && admitted[0]?.entity === DOCUMENT_WRITE &&
        admitted[0].cacheEntity === 'Proposal' && admitted[0].op === 'create' &&
        admitted[0].projectId === pair.projectId && admitted[0].versionId === pair.versionId &&
        admitted[0].accountId === pair.owner.account && grant.active && !grant.awaiting_selection &&
        !closing && !needsDealerConsent && editingPermitted && !occupied && currentGrant.pending.actor === actor;
      if (action === 'holder') {
        const h = currentGrant.holder;
        // holder_role tells the Projects card which participant is working, and
        // is only set while the lease is live; an expired lease is not "working".
        const live = !!h && h.expiresAt > Date.now();
        const holderRole = live ? (h.actor === currentGrant.recipient ? 'recipient' : 'owner') : null;
        return reply(200, {
          holder_role: holderRole,
          editing_enabled: editingPermitted && (boundaryReady || openable || occupied),
          // Unresolved save with no live lease: editing is NOT available.
          unresolved_save: !!currentGrant.pending && !live,
          ...(currentGrant.pending && !live ? {
            receipt_protocol: 2,
            verification_state: currentGrant.pending.actor !== actor ? 'other' :
              !boundaryReady ? 'boundary' : needsDealerConsent ? 'permission' :
              !admitted?.length ? 'plan' : !(header || pub) ? 'protected' : 'eligible',
          } : {}),
          ...(pub && boundaryReady ? {verify_publication_operation:currentGrant.pending.id} : {}),
          ...(header && boundaryReady ? {verify_proposal_operation:currentGrant.pending.id} : {}),
          ...(editingPermitted && boundaryReady && !live && currentGrant.pending?.actor === actor && isCacheReceiptPlan(currentGrant.pending)
            ? { verify_cache_operation: currentGrant.pending.id } : {}),
          holder: h ? { actor: h.actor, fence: h.fence, expiresAt: h.expiresAt, label: h.actor === currentGrant.recipient ? 'Artcoustic' : (projectRow?.dealer_name || 'the dealer') } : null,
          pending: currentGrant.pending ? { id: currentGrant.pending.id, actor: currentGrant.pending.actor } : null,
          active: currentGrant.active,
          fence: currentGrant.fence,
        });
      }

      if (action === 'acquire') {
        ctx.stage = 'acquire_transition';
        if (!editSession) return denied();
        const result = await adapters.transition(currentGrant, { action: 'acquire', actor, session: editSession, fence: 0, ownerBeforeShare: ordinaryOwner });
        await annotateTransition(ctx, adapters.readGrant, currentGrant, result, actor, editSession, fence);
        if (result.status === 'ok') return reply(200, { acquired: true, fence: result.grant.fence, expiresAt: result.grant.holder?.expiresAt ?? null,
          ...(result.grant.holder?.ownerBeforeShare ? { ordinary_owner: true } : {}) });
        if (result.status === 'conflict') return reply(409, { error: 'GRANT_CHANGED' });
        if (result.status === 'in_use') {
          const h = currentGrant.holder;
          const label = h ? (h.actor === currentGrant.recipient ? 'Artcoustic' : (projectRow?.dealer_name || 'the dealer')) : null;
          return reply(409, { error: 'IN_USE', holder: h ? { actor: h.actor, fence: h.fence, expiresAt: h.expiresAt, label } : null });
        }
        if (result.status === 'recovery_required') {
          // SHARE-02R2: an unresolved PLACEMENT-CACHE write by this same actor is
          // quarantined (permanently ineligible) and released, so it cannot keep the
          // project locked. Anything else (design save, publication) stays blocked.
          // ADI recovery: a landed, digest-verified write by this actor is settled
          // (not quarantined) and acquisition is retried with a fresh fence.
          const landed = currentGrant.pending?.actor === actor
            ? await settleLandedPendingCacheWrite(entities, { grantId: currentGrant.id, records: header ? records : null, expectedId:currentGrant.pending?.id, actor, establishOutcome, readers: outcomeReaders(entities) })
            : { status: 'denied' };
          if (landed.status === 'settled') {
            const fresh = await adapters.readGrant(currentGrant.id);
            const retry = fresh ? await adapters.transition(fresh, { action: 'acquire', actor, session: editSession, fence: 0 }) : null;
            if (retry?.status === 'ok') return reply(200, { acquired: true, fence: retry.grant.fence, expiresAt: retry.grant.holder?.expiresAt ?? null, pending_settled: true });
            return reply(409, { error: 'RECOVERY_REQUIRED', pending: null });
          }
          const q = currentGrant.pending?.actor === actor
            ? await quarantineAndRelease(entities, { grantId: currentGrant.id, actor, clearHolder: true })
            : { status: 'denied' };
          if (q.status === 'quarantined') {
            const fresh = await adapters.readGrant(currentGrant.id);
            const retry = fresh ? await adapters.transition(fresh, { action: 'acquire', actor, session: editSession, fence: 0 }) : null;
            if (retry?.status === 'ok') return reply(200, { acquired: true, fence: retry.grant.fence, expiresAt: retry.grant.holder?.expiresAt ?? null, cache_quarantined: true });
          }
          return reply(409, { error: 'RECOVERY_REQUIRED', pending: currentGrant.pending ? { id: currentGrant.pending.id, actor: currentGrant.pending.actor } : null });
        }
        return denied();
      }

      if (action === 'release') {
        ctx.stage = 'release_transition';
        if (!editSession || fence === null) return denied();
        const result = await adapters.transition(currentGrant, { action: 'release', actor, session: editSession, fence, ownerBeforeShare: continuingOwn });
        await annotateTransition(ctx, adapters.readGrant, currentGrant, result, actor, editSession, fence);
        if (result.status === 'ok') return reply(200, { released: true });
        if (result.status === 'recovery_required') return reply(409, { error: 'RECOVERY_REQUIRED' });
        return denied();
      }

      if (action === 'renew') {
        ctx.stage = 'renew_transition';
        if (!editSession || fence === null) return denied();
        const renewal = { action: 'renew', actor, session: editSession, fence, ownerBeforeShare: continuingOwn };
        let result = await adapters.transition(currentGrant, renewal);
        // An authorised save can advance the grant between reading it and renewal.
        // Only retry this non-design transition on the SAME still-live lease. Read
        // the original project, parties, grant, generation and active flag again.
        const sameLease = g => g?.fence === fence && g?.holder?.actor === actor &&
          g.holder.session === editSession && g.holder.fence === fence &&
          Number.isFinite(g.holder.expiresAt) && g.holder.expiresAt > Date.now();
        if (result.status === 'conflict' && currentGrant.active && sameLease(currentGrant)) {
          ctx.stage = 'renew_recheck';
          const fresh = await one(entities.ProjectSharePilotGrant, {
            ...scope, id:currentGrant.id, generation:grant.generation, active:true,
          });
          if (fresh && !fresh.awaiting_selection && !(fresh.closing_holder?.expiresAt > Date.now()) &&
              !fresh.holder?.ownerBeforeShare && Number.isSafeInteger(fresh.revision) &&
              fresh.revision > currentGrant.revision && sameLease(currentGrant) && sameLease(fresh)) {
            // A pending save still owns its admission. Let it settle and use the
            // existing bounded renewal checks instead of competing with it.
            if (fresh.pending) return reply(503, {error:'RENEWAL_DEFERRED'});
            ctx.stage = 'renew_transition';
            result = await adapters.transition({ ...grantState(fresh), owner:pair.owner.user }, renewal);
            if (result.status === 'conflict') return reply(503, {error:'RENEWAL_DEFERRED'});
          }
        }
        await annotateTransition(ctx, adapters.readGrant, currentGrant, result, actor, editSession, fence);
        // SHARE-02R6: echo the verified session and fence so the client can validate
        // the returned authority before it restores editing.
        if (result.status === 'ok') {
          return reply(200, {
            renewed: true,
            session: result.grant.holder?.session ?? null,
            fence: result.grant.holder?.fence ?? null,
            expiresAt: result.grant.holder?.expiresAt ?? null,
          });
        }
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
        // Only the original actor may request interactive settlement.
        // Nothing to recover: never clear a live holder through this action.
        if (!currentGrant.pending) return reply(200, { recovered: false, nothing_to_recover: true });
        if (currentGrant.pending.actor !== actor) return denied();
        // A card can ask to verify only the receipt it actually observed. This
        // path never acquires, quarantines, or releases an occupied lease.
        if (Object.hasOwn(body, 'save_id')) {
          if (typeof body.save_id !== 'string' || !body.save_id || currentGrant.pending.id !== body.save_id) return reply(409, { error: 'RECOVERY_CONFLICT' });
          if (pub) {
            ctx.stage = 'publication_boundary';
            const fresh = await readEditingRecords(entities, pair);
            if (!controlledEditingReady(fresh)) return denied();
            // One fresh scoped selection and the original two stamps and snapshot digest.
            // No plan replay, cache mutation, quarantine or new authority.
            const { project, version } = fresh;
            const readers = outcomeReaders(entities);
            const cache = await readers.readCache(project.id, version.id);
            const publication = cache?.engineering_publications?.[admitted[0].fingerprint];
            if (!cache || cache.account_id !== pair.owner.account ||
                !resolvesSelection(project,version,cache,publication) ||
                await establishOutcome(currentGrant.pending, {
                  readVersion:async () => version, readCache:async () => cache,
                }) !== 'landed') return reply(409,{error:'OUTCOME_UNCERTAIN'});
            ctx.stage = 'publication_settle';
            const cleared = await compareAndSet(entities, currentGrant.id, currentGrant.revision, {
              ...currentGrant, revision: currentGrant.revision + 1, pending:null, holder:null,
            }, true, { 'pending.id':body.save_id, fence:currentGrant.fence });
            if (!cleared) return reply(409,{error:'RECOVERY_CONFLICT'});
            ctx.recovered = true;
            return reply(200,{recovered:true});
          }
          if (header) {
            ctx.stage = 'header_boundary';
            const fresh = await readEditingRecords(entities,pair);
            if (!controlledEditingReady(fresh)) return denied();
            const proof = await settleLandedPendingCacheWrite(entities, {
              grantId:currentGrant.id, actor, records:fresh, expectedId:body.save_id,
              stage: value => { ctx.stage = value; },
            });
            if (proof.status !== 'settled') return reply(409,{error:'OUTCOME_UNCERTAIN',stage:ctx.stage});
            ctx.recovered = true;
            return reply(200,{recovered:true});
          }
          const result = await reconcileExpiredCacheGrant(entities, grant);
          if (result === 'rejected') return reply(200, { recovered: true, cache_write_committed: false });
          if (result !== 'settled') return reply(409, { error: result === 'changed' ? 'RECOVERY_CONFLICT' : 'OUTCOME_UNCERTAIN' });
          ctx.recovered = true;
          return reply(200, { recovered: true });
        }
        // The pending actor is not trusted to report the outcome: the persisted
        // records must prove it. Uncertain outcomes stay blocked.
        const outcome = await establishOutcome(currentGrant.pending, outcomeReaders(entities));
        if (outcome === 'uncertain') {
          // SHARE-02R2: an unresolved PLACEMENT-CACHE write is reconstructable. It is
          // made permanently ineligible first (durable, verified marker), then released.
          // Design saves and engineering publications return not_quarantinable and
          // stay blocked exactly as before.
          const q = await quarantineAndRelease(entities, { grantId: currentGrant.id, actor, clearHolder: true });
          if (q.status === 'quarantined') return reply(200, { recovered: true, cache_quarantined: true });
          return reply(409, { error: 'OUTCOME_UNCERTAIN' });
        }
        const cleared = await compareAndSet(entities, currentGrant.id, currentGrant.revision, {
          ...currentGrant,
          revision: currentGrant.revision + 1,
          pending: null,
          holder: null,
        });
        // Monitoring evidence only: an uncertain authoritative write was proven and released.
        if (cleared) ctx.recovered = true;
        return cleared ? reply(200, { recovered: true }) : reply(409, { error: 'RECOVERY_CONFLICT' });
      }

      if (action === 'save') {
        ctx.stage = 'save_transition';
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
        if (result.status !== 'saved') await annotateTransition(ctx, adapters.readGrant, currentGrant, result, actor, editSession, fence);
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
    ctx.stage = 'open_grant_state';
    if (!grant || grant.active !== true || duplicateGrants) return denied();
    if (!Number.isSafeInteger(grant.generation) || grant.generation < 0 || grant.generation >= Number.MAX_SAFE_INTEGER) return denied();
    ctx.stage = 'owner_participant';
    const ownerAccount = await participant(entities, pair.owner, reads);
    if (!ownerAccount) return denied();
    const project = projectRow;
    // The requested version must belong to this exact project and owner account.
    ctx.stage = 'version_scope';
    const version = await one(entities.ProjectVersion, { id: pair.versionId, project_id: pair.projectId, account_id: pair.owner.account });
    if (!version) return denied();

    let reportSnapshots;
    let libraryVersions;
    if (action === 'read_project_report') {
      if ((!body.library && !body.version_id) || pair.editable !== true || sharedEditingEnabled !== true) return denied();
      ctx.stage = 'project_report_read';
      if (body.library) libraryVersions = await listVersions(entities, project.id, pair.owner.account, true);
      const result = await entities.ReportSnapshot.filter({
        account_id: pair.owner.account,
        project_id: pair.projectId,
        version_id: libraryVersions ? { $in: libraryVersions.map(v => v.id) } : version.id,
        report_type: 'project',
      }, { sort: '-generated_at', limit: libraryVersions ? 100 : 50 });
      reportSnapshots = Array.isArray(result) ? result : result?.items;
      if (!Array.isArray(reportSnapshots)) throw new Error('Unexpected report snapshot response');
    }

    ctx.stage = 'grant_generation_recheck';
    const current = await one(entities.ProjectSharePilotGrant, { ...scope, id: grant.id, generation: grant.generation, active: true });
    if (!current) return denied();

    if (action === 'read_project_report') {
      return reply(200, { items: reportSnapshots, ...(libraryVersions ? {
        project_id: project.id, versions: libraryVersions, controlled_save: project.controlled_save === true,
      } : {}) });
    }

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
  } catch (error) {
    ctx.dependency = safeErrorName(error);
    ctx.upstream = upstreamFailure(error);
    return unavailable(ctx, 'PILOT_UNAVAILABLE');
  }
}
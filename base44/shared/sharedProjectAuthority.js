import { upstreamFailure } from './sharePilotDiagnostics.js';
import { readSharePilotConfiguration } from './pilotShareFlag.js';

// Project-level sharing authority shared by projectSharePilot and
// readPublishedEngineering (SHARE-02Q1). Extracted verbatim from the pilot
// handler so that exactly one implementation of pair resolution, participant
// checks and grant lookup exists. Pure logic over an injected entities client.

// Each pilot pair is independently authorised with its own project, version,
// owner and recipient.
export const PILOT_PAIRS = [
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
    // eligible for collaborative-editing acceptance.
    editable: true,
    adminCutover: true,
    claimField: 'share02k_creation_claimed',
    projectId: '6b12c45c7f5ab82cda166a8b',
    versionId: '6b12c4770d47da831e47f3bd',
    owner: { user: '6b103d3c574489d675628ed6', account: '6afeca03dd5d3a51b1bf7d1b', membership: '6b10396782a1085403b7d33c' },
    recipient: { user: '6a830b2bf5c2a90e258e4ba5', account: '6a82f6d2eab0f206c223f012', membership: '6a830ea1be5e4f5cc807b130' },
  },
];

// General dealer sharing. Sharing with Artcoustic is a standard Sound Proof
// feature: there is no per-dealer allowlist. A dealer may start a share when the
// verified account, seat and project-ownership rules hold (resolveDealerPair and
// participant). The one recipient is the verified Artcoustic seat: it is
// re-verified through participant() on every request and never chosen by a caller.
// Once a dealer has explicitly granted, the stored grant (see explicitGrantStamp)
// is the authority for every later owner and collaborator decision.
export const ARTCOUSTIC_SHARE_RECIPIENT = {
  user: '6a830b2bf5c2a90e258e4ba5', account: '6a82f6d2eab0f206c223f012', membership: '6a830ea1be5e4f5cc807b130',
};

// SHARE-04: DISCOVERY is separate from EDITING. Every registered pair naming this
// user as the recipient is a candidate for the Shared with Me list, whether or not
// the pair is editable. Being listed grants nothing: the list action still requires
// an active grant, the verified owner and recipient participants, the project and
// its current version on every request, and open/read/editing keep their own checks.
export const registeredRecipientPairs = (userId) => PILOT_PAIRS.filter(p => p.recipient.user === userId);

export async function one(entity, query) {
  const rows = await entity.filter(query, '-created_date', 2);
  return Array.isArray(rows) && rows.length === 1 &&
    Object.entries(query).every(([key, value]) => rows[0][key] === value) ? rows[0] : null;
}

// Fetch all grant records matching a scope. Returns [] on no match.
export async function findGrants(entities, scope) {
  const rows = await entities.ProjectSharePilotGrant.filter(scope, '-created_date', 10);
  return Array.isArray(rows) ? rows.filter(r => r.awaiting_selection !== true &&
    Object.entries(scope).every(([key, value]) => r[key] === value)
  ) : [];
}

// Owner entry and first consent can arrive from different devices at the same
// instant. Select one initially inactive row on the existing owning project.
// A lost response can resume from that reference. An unselected row can
// neither hold the designer nor authorise a read.
export async function firstDealerAuthority(entities, pair, project) {
  const scope = scopeFor(pair);
  const ownerScope = { id: project.id, account_id: pair.owner.account };
  const table = entities.ProjectSharePilotGrant;
  let selectedId = project.designer_authority_id;
  if (selectedId == null) {
    // Older projects can store an explicit null. Claim only the observed
    // empty state, never an existing reference or a concurrent winner.
    const unclaimed = selectedId === null ? { $eq: null } : { $exists: false };
    const created = await table.create({ ...scope, version_id: project.active_version_id,
      owner_user_id: pair.owner.user, active: false, generation: 0, revision: 0,
      fence: 0, holder: null, pending: null, awaiting_selection: true });
    await entities.Project.updateMany({ ...ownerScope, designer_authority_id: unclaimed },
      { $set: { designer_authority_id: created.id } });
    const current = await one(entities.Project, ownerScope);
    selectedId = current?.designer_authority_id;
    if (!selectedId) return null;
    if (selectedId !== created.id) await table.delete(created.id);
  }
  if (typeof selectedId !== 'string' || !selectedId) return null;
  const selectedScope = { ...scope, id: selectedId };
  const selected = await one(table, selectedScope);
  if (!selected || selected.awaiting_selection !== true) return selected;
  await table.updateMany({ ...selectedScope, awaiting_selection: true, active: false, revision: 0 },
    { $set: { awaiting_selection: false } });
  const ready = await one(table, selectedScope);
  return ready?.awaiting_selection === false ? ready : null;
}

// A project may carry several legacy version-specific records as well as a
// single project-level record. They are one share: the earliest ACTIVE record is
// canonical; with none active, the newest record is the one a re-share reactivates.
export function canonicalGrant(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const order = (a, b) => String(a.created_date).localeCompare(String(b.created_date)) || String(a.id).localeCompare(String(b.id));
  const active = rows.filter(r => r.active === true).sort(order);
  return active[0] || [...rows].sort(order).pop();
}

// One request, one identity snapshot. Never share grants, leases, writes or
// authorisation decisions across calls. Participant still validates the full row.
export function authorityReads() {
  return { seats: new Map(), project: null };
}

function membershipRow(entities, userId, accountId, reads) {
  const key = JSON.stringify([userId, accountId]);
  if (reads?.seats.has(key)) return reads.seats.get(key);
  const row = one(entities.AccountMembership, { user_id: userId, account_id: accountId });
  reads?.seats.set(key, row);
  return row;
}

export async function membershipIdFor(entities, userId, accountId, reads) {
  return (await membershipRow(entities, userId, accountId, reads))?.id ?? null;
}

export function projectForPair(entities, pair, reads) {
  const project = reads?.project;
  if (project) return project.id === pair.projectId && project.account_id === pair.owner.account ? project : null;
  return one(entities.Project, { id: pair.projectId, account_id: pair.owner.account });
}

// Resolve the first-share pair for a dealer's own project. The caller must be a
// seat of the account that owns the project, and the project must carry its
// originating dealer identity and a current version; anything else is denied.
// Seat level and account eligibility are verified by participant() before any
// grant is written; the grant itself is never created here. The recipient side is
// deliberately absent: Artcoustic reads a share only through the dealer's explicit
// stored grant (resolveStoredPair).
export async function resolveDealerPair(entities, session, projectId, knownProject = null, reads) {
  const project = knownProject ?? await one(entities.Project, { id: projectId });
  if (!project?.account_id || !project.active_version_id || !project.dealer_account_id) return null;
  const recipient = ARTCOUSTIC_SHARE_RECIPIENT;
  if (project.account_id === recipient.account || session.account_id !== project.account_id) return null;
  const membership = await membershipIdFor(entities, session.id, project.account_id, reads);
  return membership ? {
    dynamic: true, editable: false, projectId, recipient, versionId: project.active_version_id,
    owner: { user: session.id, account: project.account_id, membership },
  } : null;
}

// STEP-1 — stored, explicitly authorised project grants.
// A grant is explicit only when the dealer's own grant action stamped it with the
// authorising user and time. Grants without the stamp (earlier tests, administrator
// set-up) are never honoured here, so no existing record becomes access by accident.
export const explicitGrantStamp = (userId) => ({ authorised_by_user_id: userId, authorised_at: new Date().toISOString() });

export const isExplicitGrant = (g) => !!g && typeof g.authorised_by_user_id === 'string' && g.authorised_by_user_id !== '' &&
  typeof g.authorised_at === 'string' && g.authorised_at !== '';

// SHARE-04: a share the originating dealer created before grants were stamped.
// Its registered pair names the exact project, owner user and account, and recipient,
// so the dealer's own grant record is authority without the stamp; nothing is inferred
// from a different project, owner or recipient. It then follows the same stored-share
// methodology as every other dealer share, so the dealer need not share it again.
export const isLegacyRegisteredShare = (g) => !!g && PILOT_PAIRS.some(p => p.editable !== true &&
  p.projectId === g.project_id && p.owner.account === g.owner_account_id && p.owner.user === g.owner_user_id &&
  p.recipient.account === g.recipient_account_id && p.recipient.user === g.recipient_user_id);

export const isAuthorisedShare = (g) => isExplicitGrant(g) || isLegacyRegisteredShare(g);

// The dealer user whose seat authorised the share.
const shareAuthoriser = (g) => isExplicitGrant(g) ? g.authorised_by_user_id : g.owner_user_id;

// Active, authorised grants naming this session as the collaborator.
export async function explicitRecipientGrants(entities, session) {
  const rows = await entities.ProjectSharePilotGrant.filter(
    { recipient_user_id: session.id, recipient_account_id: session.account_id, active: true }, '-created_date', 200);
  return (Array.isArray(rows) ? rows : []).filter(g => g.active === true && g.recipient_user_id === session.id &&
    g.recipient_account_id === session.account_id && isAuthorisedShare(g));
}

// One project, one owner (the originating dealer account), one collaborator and
// the project's current version, all taken from the stored explicit grant.
// Fail-closed: no originating dealer, no version, several collaborators, or a seat
// that no longer exists.
export async function resolveStoredPair(entities, session, project, reads = authorityReads()) {
  if (!project?.id || !project.account_id || !project.active_version_id || !project.dealer_account_id) return null;
  const rows = (await findGrants(entities, { project_id: project.id, owner_account_id: project.account_id })).filter(isAuthorisedShare);
  if (rows.length === 0) return null;
  if (new Set(rows.map(r => `${r.recipient_user_id}|${r.recipient_account_id}`)).size !== 1) return null;
  const g = canonicalGrant(rows);
  if (!g.recipient_user_id || !g.recipient_account_id || g.recipient_account_id === project.account_id) return null;
  const [recipientSeat, authoriserSeat] = await Promise.all([
    membershipIdFor(entities, g.recipient_user_id, g.recipient_account_id, reads),
    membershipIdFor(entities, shareAuthoriser(g), project.account_id, reads),
  ]);
  if (!recipientSeat || !authoriserSeat) return null;
  let ownerUser;
  if (session.id === g.recipient_user_id) ownerUser = g.owner_user_id;
  else if (session.account_id === project.account_id) ownerUser = session.id;
  else return null;
  const membership = ownerUser ? await membershipIdFor(entities, ownerUser, project.account_id, reads) : null;
  if (!membership) return null;
  return {
    // STEP-2: an explicit stored grant lets the collaborator edit the dealer's own
    // project through the one project-level editing lease. It stays inert until the
    // separate editing switch is on and the controlled-save boundary is in place.
    dynamic: true, stored: true, editable: true, projectId: project.id, versionId: project.active_version_id,
    owner: { user: ownerUser, account: project.account_id, membership },
    recipient: { user: g.recipient_user_id, account: g.recipient_account_id, membership: recipientSeat },
  };
}

export async function storedPairForGrant(entities, session, grant, reads) {
  const project = await one(entities.Project, { id: grant.project_id, account_id: grant.owner_account_id });
  return project ? resolveStoredPair(entities, session, project, reads) : null;
}

// The single project-access decision point for the owner and the collaborator:
// registered pilot pair, else the stored explicit grant, else (for the dealer's first
// share only) the dealer's own pair. An explicit grant always wins, so the
// owner and collaborator are resolved from the same stored record.
export async function resolveProjectPair(entities, session, projectId, reads = authorityReads()) {
  const registered = PILOT_PAIRS.find(p => p.projectId === projectId);
  // Editable pilot grants retain their original authority. A historical viewing
  // permission can become commercial editing only through the dealer's consent.
  if (registered?.editable === true) return registered;
  const project = await one(entities.Project, { id: projectId });
  if (!project) return null;
  reads.project = project;
  const stored = await resolveStoredPair(entities, session, project, reads);
  if (stored) return stored;
  const dealer = await resolveDealerPair(entities, session, projectId, project, reads);
  return dealer && registered ? { ...dealer, legacyViewingGrant: true } : dealer;
}

export async function participant(entities, identity, reads) {
  const user = await one(entities.User, { id: identity.user });
  const role = identity.role ?? 'user';
  if (user?.role !== role || user.account_id !== identity.account || user.is_verified !== true ||
      user.disabled === true) return null;
  if (role === 'user') {
    if (user.soundproof_access_enabled !== true) return null;
    const seat = await membershipRow(entities, identity.user, identity.account, reads);
    if (seat?.id !== identity.membership || seat.status !== 'active' || seat.access_level !== 'FULL_ACCESS') return null;
  }
  const account = await one(entities.Account, { id: identity.account });
  if (account?.status !== 'active' || account.soundproof_eligible !== true ||
      (role === 'admin' && account.account_type !== 'admin')) return null;
  const expiry = account.soundproof_access_expires_at;
  return expiry == null || Date.parse(expiry) > Date.now() ? account : null;
}

export function scopeFor(pair) {
  return {
    // SHARE-02K: sharing is PROJECT-level. The grant is keyed by project, owner
    // account and recipient only; version_id on a grant is informational.
    project_id: pair.projectId,
    owner_account_id: pair.owner.account,
    // Dealer-account pairs are keyed by project/account; the sharing dealer user
    // is recorded on the grant, so any authorised seat sees one grant.
    ...(pair.dynamic ? {} : { owner_user_id: pair.owner.user }),
    recipient_account_id: pair.recipient.account,
    recipient_user_id: pair.recipient.user,
  };
}

// SHARE-02Q1 — authorised shared engineering evidence retrieval. Returns
// { project, version } for an authenticated owner or collaborator of an actively
// shared project at the exact project/version/owner account, or null (denied).
// Read-only; never writes or widens any entity permission.
export async function authoriseSharedEngineeringRead(entities, session, projectId, versionId, { strict = false } = {}) {
  try {
    if (!session?.id || typeof projectId !== 'string' || !projectId || typeof versionId !== 'string' || !versionId) return null;
    const reads = authorityReads();
    const resolved = await resolveProjectPair(entities, session, projectId, reads);
    if (!resolved) return null;
    const project = await projectForPair(entities, resolved, reads);
    if (!project) return null;
    const pair = { ...resolved, versionId };
    let identity;
    if (session.id === pair.owner.user) identity = pair.owner;
    else if (session.id === pair.recipient.user) identity = pair.recipient;
    else return null;
    if (session.role !== (identity.role ?? 'user')) return null;
    if (!await participant(entities, identity, reads)) return null;
    const scope = scopeFor(pair);
    const grant = canonicalGrant(await findGrants(entities, scope));
    if (!grant || grant.active !== true) return null;
    if (!Number.isSafeInteger(grant.generation) || grant.generation < 0 || grant.generation >= Number.MAX_SAFE_INTEGER) return null;
    if (identity !== pair.owner && !await participant(entities, pair.owner, reads)) return null;
    const version = await one(entities.ProjectVersion, { id: versionId, project_id: pair.projectId, account_id: pair.owner.account });
    if (!version) return null;
    const current = await one(entities.ProjectSharePilotGrant, { ...scope, id: grant.id, generation: grant.generation, active: true });
    return current ? { project, version, pair, grant: current } : null;
  } catch (error) {
    if (strict) throw error;
    return null;
  }
}

// Read authority is independent of the editing lease. A failed dependency
// cannot grant access, and it cannot establish that access was denied.
export async function resolveSharedEvidenceRead(entities, session, projectId, versionId) {
  const config = await readSharePilotConfiguration(entities);
  if (config.status !== 'enabled') {
    return { status: config.status === 'unavailable' ? 'unavailable' : 'denied',
      ...(config.upstream?.retry_after ? {retry_after:config.upstream.retry_after} : {}),
      ...(config.upstream?.upstream_status ? {upstream_status:config.upstream.upstream_status} : {}) };
  }
  try {
    const scope = await authoriseSharedEngineeringRead(entities, session, projectId, versionId, { strict: true });
    return scope ? { status: 'allowed', scope } : { status: 'denied' };
  } catch (error) {
    const {upstream_status:upstream,retry_after} = upstreamFailure(error);
    return { status: 'unavailable', ...(retry_after ? {retry_after} : {}), ...(Number.isInteger(upstream) && upstream>=400 && upstream<=599 ? {upstream_status:upstream} : {}) };
  }
}
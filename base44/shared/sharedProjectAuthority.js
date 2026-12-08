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

// SHARE-02K: account-level, read-only sharing authorisation. Every request still
// validates project ownership, dealer identity, the exact version, the recipient
// identity and the dealer's own explicit grant action.
// STEP-1: this list now only decides who may START a share. Once a dealer has
// explicitly granted, the stored grant (see explicitGrantStamp) is the authority
// for every later owner and collaborator decision.
export const DEALER_SHARE_AUTHORISATIONS = [
  {
    // Cinema Rooms
    ownerAccount: '6afeca03dd5d3a51b1bf7d1b',
    dealerAccountId: '0e99c41e-713d-4497-af9c-14fb1fd9f719',
    recipient: { user: '6a830b2bf5c2a90e258e4ba5', account: '6a82f6d2eab0f206c223f012', membership: '6a830ea1be5e4f5cc807b130' },
  },
];

export async function one(entity, query) {
  const rows = await entity.filter(query, '-created_date', 2);
  return Array.isArray(rows) && rows.length === 1 &&
    Object.entries(query).every(([key, value]) => rows[0][key] === value) ? rows[0] : null;
}

// Fetch all grant records matching a scope. Returns [] on no match.
export async function findGrants(entities, scope) {
  const rows = await entities.ProjectSharePilotGrant.filter(scope, '-created_date', 10);
  return Array.isArray(rows) ? rows.filter(r =>
    Object.entries(scope).every(([key, value]) => r[key] === value)
  ) : [];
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

export async function membershipIdFor(entities, userId, accountId) {
  const seat = await one(entities.AccountMembership, { user_id: userId, account_id: accountId });
  return seat?.id ?? null;
}

// Resolve a read-only pair for a project owned by an authorised dealer account.
// Returns null (denied) for any project, account, dealer identity or session
// that does not match. The grant itself is never created here.
export async function resolveDealerPair(entities, session, projectId, knownProject = null) {
  const project = knownProject ?? await one(entities.Project, { id: projectId });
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

// STEP-1 — stored, explicitly authorised project grants.
// A grant is explicit only when the dealer's own grant action stamped it with the
// authorising user and time. Grants without the stamp (earlier tests, administrator
// set-up) are never honoured here, so no existing record becomes access by accident.
export const explicitGrantStamp = (userId) => ({ authorised_by_user_id: userId, authorised_at: new Date().toISOString() });

export const isExplicitGrant = (g) => !!g && typeof g.authorised_by_user_id === 'string' && g.authorised_by_user_id !== '' &&
  typeof g.authorised_at === 'string' && g.authorised_at !== '';

// Active, explicit grants naming this session as the collaborator.
export async function explicitRecipientGrants(entities, session) {
  const rows = await entities.ProjectSharePilotGrant.filter(
    { recipient_user_id: session.id, recipient_account_id: session.account_id, active: true }, '-created_date', 200);
  return (Array.isArray(rows) ? rows : []).filter(g => g.active === true && g.recipient_user_id === session.id &&
    g.recipient_account_id === session.account_id && isExplicitGrant(g));
}

// One project, one owner (the originating dealer account), one collaborator and
// the project's current version, all taken from the stored explicit grant.
// Fail-closed: no originating dealer, no version, several collaborators, a seat
// that no longer exists, or an allowlisted dealer whose identity does not match.
export async function resolveStoredPair(entities, session, project) {
  if (!project?.id || !project.account_id || !project.active_version_id || !project.dealer_account_id) return null;
  const allowlisted = DEALER_SHARE_AUTHORISATIONS.find(a => a.ownerAccount === project.account_id);
  if (allowlisted && allowlisted.dealerAccountId !== project.dealer_account_id) return null;
  const rows = (await findGrants(entities, { project_id: project.id, owner_account_id: project.account_id })).filter(isExplicitGrant);
  if (rows.length === 0) return null;
  if (new Set(rows.map(r => `${r.recipient_user_id}|${r.recipient_account_id}`)).size !== 1) return null;
  const g = canonicalGrant(rows);
  if (!g.recipient_user_id || !g.recipient_account_id || g.recipient_account_id === project.account_id) return null;
  const [recipientSeat, authoriserSeat] = await Promise.all([
    membershipIdFor(entities, g.recipient_user_id, g.recipient_account_id),
    membershipIdFor(entities, g.authorised_by_user_id, project.account_id),
  ]);
  if (!recipientSeat || !authoriserSeat) return null;
  let ownerUser;
  if (session.id === g.recipient_user_id) ownerUser = g.owner_user_id;
  else if (session.account_id === project.account_id) ownerUser = session.id;
  else return null;
  const membership = ownerUser ? await membershipIdFor(entities, ownerUser, project.account_id) : null;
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

export async function storedPairForGrant(entities, session, grant) {
  const project = await one(entities.Project, { id: grant.project_id, account_id: grant.owner_account_id });
  return project ? resolveStoredPair(entities, session, project) : null;
}

// The single project-access decision point for the owner and the collaborator:
// registered pilot pair, else the stored explicit grant, else (for the dealer's first
// share only) the dealer-authorised pair. An explicit grant always wins, so the
// owner and collaborator are resolved from the same stored record.
export async function resolveProjectPair(entities, session, projectId) {
  const registered = PILOT_PAIRS.find(p => p.projectId === projectId);
  if (registered) return registered;
  const project = await one(entities.Project, { id: projectId });
  if (!project) return null;
  return (await resolveStoredPair(entities, session, project)) || await resolveDealerPair(entities, session, projectId, project);
}

export async function participant(entities, identity) {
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
    const resolved = await resolveProjectPair(entities, session, projectId);
    if (!resolved) return null;
    const project = await one(entities.Project, { id: resolved.projectId, account_id: resolved.owner.account });
    if (!project) return null;
    const pair = { ...resolved, versionId };
    let identity;
    if (session.id === pair.owner.user) identity = pair.owner;
    else if (session.id === pair.recipient.user) identity = pair.recipient;
    else return null;
    if (session.role !== (identity.role ?? 'user')) return null;
    if (!await participant(entities, identity)) return null;
    const scope = scopeFor(pair);
    const grant = canonicalGrant(await findGrants(entities, scope));
    if (!grant || grant.active !== true) return null;
    if (!Number.isSafeInteger(grant.generation) || grant.generation < 0 || grant.generation >= Number.MAX_SAFE_INTEGER) return null;
    if (!await participant(entities, pair.owner)) return null;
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
    return { status: config.status === 'unavailable' ? 'unavailable' : 'denied' };
  }
  try {
    const scope = await authoriseSharedEngineeringRead(entities, session, projectId, versionId, { strict: true });
    return scope ? { status: 'allowed', scope } : { status: 'denied' };
  } catch {
    return { status: 'unavailable' };
  }
}
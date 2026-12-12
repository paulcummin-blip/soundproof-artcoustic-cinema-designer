// Grant persistence adapters for the editing authority. Moved verbatim from the
// pilot handler (SHARE-02Q2) so projectSharePilot and publishEngineering share
// one implementation.

// Map a DB grant record to the editing-authority grant shape.
export function grantState(record) {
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
export async function compareAndSet(entities, grantId, expectedRevision, next, expectedActive, expectedState = {}) {
  try {
    const update = { $set: {
      revision: next.revision,
      holder: next.holder ?? null,
      pending: next.pending ?? null,
      fence: next.fence,
      active: next.active,
    } };
    const attempt = async (revision) => (await entities.ProjectSharePilotGrant.updateMany(
      { ...expectedState, id: grantId, revision, ...(typeof expectedActive === "boolean" ? { active: expectedActive } : {}) },
      update,
    ))?.updated === 1;
    if (await attempt(expectedRevision)) return true;
    // SHARE-04: a grant created before editing revisions existed has no revision field
    // and reads as revision 0 (grantState). Match that exact state; the write below
    // stamps the revision, so this can succeed only once.
    return expectedRevision === 0 ? await attempt({ $exists: false }) : false;
  } catch {
    return false;
  }
}

// readGrant: fetch the current grant record and map it to the editing shape.
export async function readGrant(entities, grantId) {
  const rows = await entities.ProjectSharePilotGrant.filter({ id: grantId }, '-created_date', 2);
  return Array.isArray(rows) && rows.length === 1 ? grantState(rows[0]) : null;
}

// Stale-authority reset, applied when a grant is revoked or re-shared. An old
// editing holder must never regain authority through a later re-share: with no
// pending write the holder is cleared; with a pending write the holder is kept
// only so the admitted write can still be settled, and its lease is expired so
// it cannot renew, admit or save. A fresh acquire (new fence) is then required.
export function staleAuthorityReset(record) {
  if (!record?.holder) return { guard: {}, set: {} };
  const revision = Number.isInteger(record.revision) ? record.revision : 0;
  return {
    guard: Number.isInteger(record.revision) ? { revision: record.revision } : {},
    set: {
      holder: record.pending ? { ...record.holder, expiresAt: 0 } : null,
      revision: revision + 1,
    },
  };
}
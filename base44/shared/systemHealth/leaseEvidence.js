// One bounded, read-only look at who holds editing control, taken only AFTER a renew or
// release failed with a service error. The failure itself cannot say whether the editor
// still holds control or whether another authorised user is blocked, and the dealer
// impact (not the operation name) decides severity. Routine successful renewals and
// releases never reach this module, so they cost no monitoring requests.
//
// It changes nothing: no lease, grant, session or fence is written or repaired here.

import { leaseEvidenceFromGrant } from './collaborationFailurePolicy.js';

const rows = (page) => (Array.isArray(page) ? page : page?.items);

/** @returns null when no read is needed, otherwise { checked, holder, live }. */
export async function readLeaseEvidence(entities, diagnostic, now = Date.now()) {
  const d = diagnostic || {};
  if (!['renew', 'release'].includes(d.action) || Number(d.http_status) !== 503 || !d.project_id) return null;
  try {
    const found = rows(await entities.ProjectSharePilotGrant.filter({ project_id: d.project_id, active: true }, { limit: 5 }));
    if (!Array.isArray(found)) return leaseEvidenceFromGrant(undefined, d.acting_user_id, now);
    const grant = found.find((g) => !d.version_id || g.version_id === d.version_id) || null;
    return leaseEvidenceFromGrant(grant, d.acting_user_id, now);
  } catch {
    // An unreadable grant is stated as Unknown, never as proof either way.
    return leaseEvidenceFromGrant(undefined, d.acting_user_id, now);
  }
}
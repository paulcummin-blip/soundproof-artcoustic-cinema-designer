// Telemetry-only attribution for collaborators on a shared project.
//
// Sharing is a standard feature, so attribution follows the same authority as the
// shared project itself: the verified owning dealer account, the dealer's explicit
// stored grant, and the verified collaborator seat (authoriseSharedEngineeringRead).
// There is no project, account or user allowlist here.
//
// Returning an account never grants project reads or design writes. It only names
// the originating dealer on a System Health record. An owner is not attributed here
// (owners resolve through ordinary project ownership), and anyone who is not the
// grant's collaborator for this exact project and version gets null.
import { authoriseSharedEngineeringRead } from '../sharedProjectAuthority.js';

export async function collaborativeTelemetryAttribution(entities, user, projectId, versionId) {
  if (!user?.id || !user.account_id || user.role !== 'user' || user.is_verified !== true ||
      user.disabled === true || user.soundproof_access_enabled !== true) return null;
  const shared = await authoriseSharedEngineeringRead(entities, user, projectId, versionId).catch(() => null);
  if (!shared) return null;
  const { pair, project } = shared;
  // The acting identity must be the collaborator, never the owner or a third party.
  if (user.id !== pair.recipient.user || user.account_id !== pair.recipient.account ||
      pair.recipient.account === project.account_id) return null;
  return {
    ownerAccountId: project.account_id,
    actingAccountId: user.account_id,
    userId: user.id,
    projectId,
    versionId,
  };
}

// The originating dealer account for a collaborator's System Health record.
export async function collaborativeTelemetryAccount(entities, user, projectId, versionId) {
  return (await collaborativeTelemetryAttribution(entities, user, projectId, versionId))?.ownerAccountId ?? null;
}
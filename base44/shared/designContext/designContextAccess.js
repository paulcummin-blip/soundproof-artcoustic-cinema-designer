import { authoriseSharedEngineeringRead, resolveSharedEvidenceRead } from '../sharedProjectAuthority.js';
import { readSharePilotEnabled } from '../pilotShareFlag.js';
import { parseEditingFlag } from '../sharedEngineeringPublication.js';

// Preserve the authenticated entity path for ordinary owned designs. For the
// editable pilot, the server verifies the exact shared version before using the
// corresponding service entities. Read-only shares do not gain context access.
export async function resolveDesignContextAccess(base44, user, { projectId, versionId, write, editingEnabled, editSession, fence, distinguishReadFailure = false }) {
  const owned = base44.entities;
  const project = await owned.Project.get(projectId).catch(() => null);
  const version = project?.id ? await owned.ProjectVersion.get(versionId).catch(() => null) : null;
  const ownedVersion = version?.id && String(version.project_id || '') === String(projectId);
  const controlled = ownedVersion && (project.controlled_save === true || version.controlled_save === true);
  if (ownedVersion && !controlled) return { project, version, entities: owned, viaShared: false };

  const service = base44.asServiceRole?.entities;
  const evidenceRead = distinguishReadFailure && service
    ? await resolveSharedEvidenceRead(service, user, projectId, versionId)
    : null;
  if (evidenceRead?.status === 'unavailable') {
    return { status: 503, error: 'Document verification unavailable.', ...(evidenceRead.retry_after ? { retry_after:evidenceRead.retry_after } : {}), ...(evidenceRead.upstream_status ? { upstream_status:evidenceRead.upstream_status } : {}) };
  }
  const shared = evidenceRead ? evidenceRead.scope
    : service && await readSharePilotEnabled(service)
      ? await authoriseSharedEngineeringRead(service, user, projectId, versionId)
      : null;
  if (shared?.pair?.editable !== true ||
      shared.project.controlled_save !== true || shared.version.controlled_save !== true) {
    if (ownedVersion && !write) return { project, version, entities: owned, viaShared: false };
    if (ownedVersion) return { status: 403, error: 'Editing control is required to save Design Context.' };
    return { status: 404, error: project?.id ? 'That design version is not part of this project.' : 'That project was not found.' };
  }

  if (write) {
    const { holder, pending } = shared.grant;
    if (!parseEditingFlag(editingEnabled) || typeof editSession !== 'string' || !editSession ||
        !Number.isInteger(fence) || !holder || holder.actor !== user.id ||
        holder.session !== editSession || holder.fence !== fence || !(holder.expiresAt > Date.now())) {
      return { status: 403, error: 'Editing control is required to save Design Context.' };
    }
    if (pending) return { status: 409, error: 'Wait for the current save to settle before saving Design Context.' };
  }

  return { project: shared.project, version: shared.version, entities: service, viaShared: true, shared };
}

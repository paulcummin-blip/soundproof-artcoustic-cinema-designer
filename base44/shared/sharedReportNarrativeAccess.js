import { documentError, requireDocumentContext, resolveDocumentAccess, writeSharedReportSnapshot } from './controlledDocumentWrite.js';
import { requireReportPublication } from './saveSharedReportSnapshot.js';
import { selectCanonicalReportSnapshot } from './reportSnapshotCanonical.js';

export async function sharedReportNarrativeAccess(base44, user, body, write) {
  const scope = await resolveDocumentAccess(base44, user, body, write);
  if (!scope.viaShared) return scope.entities;
  const { project, version, entities } = scope;
  const identity = { project_id: project.id, version_id: version.id, account_id: project.account_id };
  let selected;
  return {
    Project: { get: async id => id === project.id ? project : null },
    ProjectVersion: { get: async id => id === version.id ? version : null },
    ProposalAsset: { filter: async () => entities.ProposalAsset.filter({
      project_id: project.id, account_id: project.account_id,
    }, { limit: 100 }) },
    DesignContext: { filter: async () => entities.DesignContext.filter(identity, { limit: 2 }) },
    ReportSnapshot: {
      filter: async () => {
        const page = await entities.ReportSnapshot.filter({ ...identity, report_type: 'project' }, { limit: 50 });
        selected = selectCanonicalReportSnapshot(Array.isArray(page) ? page : page?.items,
          { reportType: 'project', currentFingerprint: version.published_fingerprint });
        return { items: selected ? [selected] : [] };
      },
      update: async (id, patch) => {
        if (!write || !selected || id !== selected.id || !patch.payload?.design_intent) {
          throw documentError(403, 'The report narrative cannot be saved.');
        }
        const fresh = await resolveDocumentAccess(base44, user, body, true);
        await requireReportPublication(fresh, selected.source_fingerprints?.engineeringFingerprint);
        await requireDocumentContext(fresh, patch.payload.design_intent.context_revision || body.context_revision);
        return writeSharedReportSnapshot({
          scope: fresh, user, body: { ...body, context_revision: patch.payload.design_intent.context_revision || body.context_revision }, previous: selected,
          record: { payload: { ...selected.payload, design_intent: patch.payload.design_intent } },
        });
      },
    },
  };
}

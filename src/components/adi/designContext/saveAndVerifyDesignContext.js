import { contextRevision, persistedContextContains, readContextRecord } from './designContextPersistence.js';
// Normalise the optional Project Context exactly as the server does (normaliseProjectContext/asText):
// a non-string or empty/whitespace value becomes null, so an empty field never mismatches a stored null.
const normaliseOptionalText = v => {
  if (typeof v !== 'string') return null;
  const trimmed = v.trim();
  return trimmed.length > 0 ? trimmed : null;
};
/** Save, then independently read the saved answers. Never resolves success on an unverified write.
 *  The optional free-text Project Context is saved alongside the items and verified the same way;
 *  it never overwrites or discards existing question answers. A non-empty project_context forces a
 *  save even when there are no items, so the designer's note is never lost. */
export async function saveAndVerifyDesignContext({ base44, projectId, versionId, items = [], projectContext = null, shared = false, editingControl }) {
  const normalisedContext = normaliseOptionalText(projectContext);
  let acknowledgedRevision = null;
  if (items.length || normalisedContext !== null) {
    const response = await base44.functions.invoke('saveDesignContext', {
      project_id: projectId, version_id: versionId, context_items: items,
      project_context: normalisedContext,
      ...(editingControl?.projectId === projectId ? { editing_session: editingControl.session, editing_fence: editingControl.fence } : {}),
    });
    const data = response?.data;
    if (data?.ok !== true || data.saved !== true || data.verified !== true || !data.context_revision) {
      throw new Error('Your answers could not be confirmed as saved. Please retry saving.');
    }
    acknowledgedRevision = data.context_revision;
  }
  let entities = base44.entities;
  if (shared) {
    entities = { DesignContext: { filter: async () => {
      const response = await base44.functions.invoke('discoverDesignContextQuestions', {
        project_id: projectId, version_id: versionId, read_only: true,
      });
      if (response?.data?.ok !== true) throw new Error('The saved Design Context could not be read.');
      return response.data.record ? [response.data.record] : [];
    } } };
  }
  const record = await readContextRecord(entities, projectId, versionId);
  const revision = contextRevision(record);
  const confirmedContext = normaliseOptionalText(record?.project_context);
  if (!persistedContextContains(record, items) || confirmedContext !== normalisedContext
    || (acknowledgedRevision && revision !== acknowledgedRevision)) {
    throw new Error('The saved answers could not be verified. Your entries are still here; please retry saving.');
  }
  return revision;
}
import { readWithRecovery } from './contextReadRecovery.js';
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
export async function saveAndVerifyDesignContext({ base44, projectId, versionId, items = [], removedQuestionIds = [], projectContext = null, forceSave = false, shared = false, editingControl, expectedRevision, designRevision, current = () => true }) {
  const normalisedContext = normaliseOptionalText(projectContext);
  let acknowledgedRevision = null;
  let uncertain = null;
  if (items.length || removedQuestionIds.length || normalisedContext !== null || forceSave) {
    if (!current() || (shared && (editingControl?.projectId !== projectId || editingControl.status !== 'editing' ||
        !editingControl.session || !Number.isInteger(editingControl.fence) || !(editingControl.expiresAt > Date.now())))) {
      throw new Error('Check your editing access before saving.');
    }
    let response;
    try {
      response = await base44.functions.invoke('saveDesignContext', {
      expected_context_revision: expectedRevision, design_revision: designRevision,
      project_id: projectId, version_id: versionId, context_items: items,
      ...(removedQuestionIds.length ? { removed_question_ids: removedQuestionIds } : {}),
      project_context: normalisedContext,
      ...(editingControl?.projectId === projectId ? { editing_session: editingControl.session, editing_fence: editingControl.fence } : {}),
      });
    } catch (error) {
      const code = error?.response?.status ?? error?.status;
      if (!shared || !current() || (code && code < 500) || error?.response?.data?.rate_limited ||
          error?.response?.data?.retry_after != null) throw error;
      uncertain = error;
    }
    const data = response?.data;
    if (!uncertain && (data?.ok !== true || data.saved !== true || data.verified !== true || !data.context_revision)) {
      throw new Error('Your answers could not be confirmed as saved. Please retry saving.');
    }
    acknowledgedRevision = data?.context_revision;
  }
  let entities = base44.entities;
  if (shared) {
    entities = { DesignContext: { filter: async () => {
      if (!current()) throw new Error('The project has changed.');
      const response = await readWithRecovery(() => base44.functions.invoke('discoverDesignContextQuestions', {
        project_id: projectId, version_id: versionId, read_only: true,
      }), current);
      if (response?.data?.ok !== true) throw new Error('The saved Design Context could not be read.');
      if (designRevision != null && response.data.design_revision !== designRevision)
        throw Object.assign(new Error('Check the latest design before continuing.'), {status:409});
      return response.data.record ? [response.data.record] : [];
    } } };
  }
  const record = await readContextRecord(entities, projectId, versionId);
  const revision = contextRevision(record);
  const confirmedContext = normaliseOptionalText(record?.project_context);
  if (!current() || (uncertain && (!record || revision === expectedRevision)) ||
    !persistedContextContains(record, items) || confirmedContext !== normalisedContext
    || removedQuestionIds.some((id) => (record?.context_items || []).some((item) => item?.question_id === id))
    || (acknowledgedRevision && revision !== acknowledgedRevision)) {
    throw new Error('The saved answers could not be verified. Your entries are still here; please retry saving.');
  }
  return revision;
}
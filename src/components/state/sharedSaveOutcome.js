// A lost write response may be reconciled against the same stamped save.
// An unverified response is never permission to re-send the write.
export async function reconcileSharedSave({
  projectId, versionId, fence, saveId, revision, sharedFields, readDesign, readHolder, settle, isCurrent,
}) {
  const { project, version } = await readDesign();
  if (!isCurrent() || project?.id !== projectId || version?.project_id !== projectId
      || (versionId && version.id !== versionId)
      || version.design_state?._sharedSaveId !== saveId
      || !Number.isFinite(Date.parse(version.updated_date))
      || Date.parse(version.updated_date) <= Date.parse(revision)) return null;
  if (Object.entries(sharedFields || {}).some(([field, value]) =>
    JSON.stringify(project[field]) !== JSON.stringify(value))) return null;

  const { active, holder, pending } = await readHolder();
  if (!isCurrent() || active !== true || holder?.fence !== fence
      || holder.actor !== version.design_state._sharedEditBy
      || !(holder.expiresAt > Date.now())) return null;
  if (pending && (pending.id !== saveId || pending.actor !== holder.actor || !await settle())) return null;
  return isCurrent() ? { saved: true, saveId, revision: version.updated_date } : null;
}

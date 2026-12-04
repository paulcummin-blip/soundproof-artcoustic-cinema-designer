// SHARE-02Q1: a cached engineering record read through a sharing grant must
// belong to the exact project, version and owner account it was authorised for.
// A missing record is fine (nothing to conflict); a record naming a different
// project, version or account is conflicting evidence and is refused.
export function cacheMatchesSharedIdentity(cacheRecord, project, version) {
  if (!cacheRecord) return true;
  if (cacheRecord.project_id && cacheRecord.project_id !== project?.id) return false;
  if (cacheRecord.version_id && cacheRecord.version_id !== version?.id) return false;
  if (cacheRecord.account_id && project?.account_id && cacheRecord.account_id !== project.account_id) return false;
  return true;
}
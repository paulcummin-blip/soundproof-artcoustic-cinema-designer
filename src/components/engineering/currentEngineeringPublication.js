// Reuse only the audited current pointer for this exact project, version and bass result.
export function currentEngineeringPublication(read, { projectId, versionId, engineeringFingerprint, bassFingerprint }) {
  const publication = read?.publication;
  const identity = publication?.report_snapshot?.report_project;
  return read?.readState === "success"
    && read?.status === "published"
    && read?.acknowledgement?.durably_published === true
    && read?.acknowledgement?.complete === true
    && read?.acknowledgement?.fingerprint_matches === true
    && read?.version?.id === versionId
    && read?.version?.published_fingerprint === engineeringFingerprint
    && publication?.engineering_fingerprint === engineeringFingerprint
    && identity?.project_id === projectId
    && identity?.version_id === versionId
    && (publication?.provenance?.bass_fingerprint || null) === (bassFingerprint || null)
    ? publication : null;
}

// Still subject to the server's fenced atomic admission after this probe.
export function canRequestSharedPublication(holder, fence, now = Date.now()) {
  return Number.isInteger(fence) && holder?.active === true
    && holder?.editing_enabled === true && holder?.pending === null
    && holder?.holder?.fence === fence && Number.isFinite(holder?.holder?.expiresAt)
    && holder.holder.expiresAt > now;
}

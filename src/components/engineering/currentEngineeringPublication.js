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


// Reuse the server's independent readback only on a direct owner acknowledgement.
// Ambiguous replies, old contracts and shared editing keep their normal read path.
export function ownerPublicationReadback(body, scope) {
  const { projectId, versionId, bassFingerprint, inputsFingerprint } = scope;
  const { publication, version, acknowledgement, cache } = body || {};
  const proof = publication?.bass_evidence;
  if (!bassFingerprint || !inputsFingerprint || body?.editing_settled !== true ||
      !version?.revision || !version.published_at || version.published_at !== publication?.published_at ||
      cache?.project_id !== projectId || cache?.version_id !== versionId ||
      cache?.current_fingerprint !== bassFingerprint ||
      publication?.provenance?.engineering_inputs_fingerprint !== inputsFingerprint ||
      proof?.fingerprint !== bassFingerprint || proof?.jobResultFingerprint !== bassFingerprint ||
      proof?.authorityContract?.job?.resultFingerprint !== bassFingerprint ||
      !proof?.graphPayload?.postEqRspCurve?.length) return null;
  const result = { publication, version, acknowledgement, status: "published",
    requestedEngineeringFingerprint: null, readState: "success", error: null };
  return currentEngineeringPublication(result, scope) ? result : null;
}

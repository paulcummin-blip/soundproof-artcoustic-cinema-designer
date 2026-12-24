// SHARE-02Q4B: status and readiness views need the frozen publications for the
// fingerprints they compare. They read them through the authorised
// readPublishedEngineering operation (owner, or authorised collaborator), the
// same authority the reports use, never the cache entity directly.

import { fetchDurablePublication } from "@/components/engineering/versionedEngineeringAuthority";

/** The first fingerprint is the version's current pointer. Remaining keys
 * are immutable historical publications used for document comparison. */
export async function readPublicationMap(projectId, versionId, fingerprints, { force = false, onCurrentRead, onMissingHistory } = {}) {
  const [current, ...history] = [...new Set((fingerprints || []).filter(Boolean))];
  if (!projectId || !versionId || !current) return null;
  const assertReadable = (result) => {
    if (result?.readState !== "success") {
      throw Object.assign(new Error(result?.error || "Saved engineering evidence could not be read."),
        { status: result?.upstreamStatus ?? result?.httpStatus ?? null });
    }
  };
  const verified = (result, fingerprint) => {
    const publication = result?.publication;
    const identity = publication?.report_snapshot?.report_project;
    return result?.version?.id === versionId
      && result?.acknowledgement?.durably_published === true
      && publication?.engineering_fingerprint === fingerprint
      && identity?.project_id === projectId && identity?.version_id === versionId;
  };
  const read = fetchDurablePublication(projectId, versionId, { force, joinPending: true });
  onCurrentRead?.(read);
  const result = await read;
  assertReadable(result);
  if(result.status==='stale' && result.evidenceState==='design_changed' && result.version?.published_fingerprint===current){
    throw Object.assign(new Error('The saved design has changed.'),{code:'DESIGN_CHANGED'});
  }
  if (result.version?.published_fingerprint !== current || !verified(result, current)) {
    const state = result.version?.published_fingerprint === current ? result.evidenceState : 'pointer_changed';
    throw Object.assign(new Error("Current engineering evidence could not be verified."), {
      code: ['missing','incomplete','ownership_conflict','selection_conflict','pointer_changed'].includes(state) ? state : 'unverified',
    });
  }
  const historical = [];
  async function readPrior(fingerprint){
    const saved = await fetchDurablePublication(projectId, versionId, { engineeringFingerprint: fingerprint, force, joinPending: true });
    // Only a definitive absence is eligible for an issue receipt. An error,
    // failed audit or scope mismatch must remain a verification failure.
    if (saved?.readState === 'success' && saved.status === 'stale' &&
        saved.evidenceState === 'missing' && !saved.publication &&
        saved.version?.id === versionId && saved.version.published_fingerprint === current &&
        saved.requestedEngineeringFingerprint === fingerprint) onMissingHistory?.(fingerprint);
    return [fingerprint, saved?.readState === "success" && verified(saved, fingerprint) ? saved.publication : null];
  }
  for(let i=0;i<history.length;i+=2)historical.push(...await Promise.all(history.slice(i,i+2).map(readPrior)));
  return Object.fromEntries([[current, result.publication], ...historical.filter(([, publication]) => publication)]);
}

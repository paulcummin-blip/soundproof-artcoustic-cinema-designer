/**
 * autoPublicationDecision
 * -----------------------
 * ADI-ARCH-01 Gate 1. Pure decision: may the AUTOMATIC publication path send
 * publishEngineering for this version right now?
 *
 * It never changes a fingerprint, a calculation or a gate. It only refuses to
 * publish over a VERIFIED prior durable publication unless there is a genuine
 * reason: a changed design or new bass result was saved, publication was asked
 * for explicitly, or a previous publication write for exactly this fingerprint
 * was left uncertain.
 *
 * A failed or unverifiable read is not absence: the caller already stops on it.
 */

/** The prior publication, only when the durable read verifies it end to end. */
export function verifiedPriorPublication(read, { projectId, versionId }) {
  const publication = read?.publication;
  const identity = publication?.report_snapshot?.report_project;
  return read?.readState === 'success'
    && read?.status === 'published'
    && read?.acknowledgement?.durably_published === true
    && read?.acknowledgement?.complete === true
    && read?.version?.id === versionId
    && !!publication?.engineering_fingerprint
    && read?.version?.published_fingerprint === publication.engineering_fingerprint
    && identity?.project_id === projectId
    && identity?.version_id === versionId
    ? publication : null;
}

export const AUTO_PUBLICATION_REASON = Object.freeze({
  READ_NOT_VERIFIED: 'read-not-verified',
  NO_VERIFIED_PRIOR: 'no-verified-prior-publication',
  LEGACY_PRIOR: 'legacy-prior-publication',
  GENUINE_INTENT: 'genuine-engineering-intent',
  UNCERTAIN_WRITE: 'uncertain-publication-write',
  UNCHANGED_REOPEN: 'unchanged-reopen',
});

/**
 * @param {object} p
 * @param {object} p.saved            durable read result
 * @param {string} p.projectId
 * @param {string} p.versionId
 * @param {object|null} p.intent      readEngineeringPublicationIntent result
 * @param {object|null} p.lastAttempt readPublicationAttempt result
 * @param {string} p.engineeringFingerprint current fingerprint
 * @param {(publication:object)=>boolean} p.isLegacy
 */
export function decideAutoPublication({ saved, projectId, versionId, intent, lastAttempt, engineeringFingerprint, isLegacy }) {
  const R = AUTO_PUBLICATION_REASON;
  if (saved?.readState !== 'success') return { publish: false, reason: R.READ_NOT_VERIFIED, prior: null };
  const prior = verifiedPriorPublication(saved, { projectId, versionId });
  if (!prior) return { publish: true, reason: R.NO_VERIFIED_PRIOR, prior: null };
  if (typeof isLegacy === 'function' && isLegacy(prior)) return { publish: true, reason: R.LEGACY_PRIOR, prior };
  if (intent) return { publish: true, reason: R.GENUINE_INTENT, prior };
  if (lastAttempt?.status === 'failed' && lastAttempt.publicationRequestSent === true
    && lastAttempt.fingerprint && lastAttempt.fingerprint === engineeringFingerprint) {
    return { publish: true, reason: R.UNCERTAIN_WRITE, prior };
  }
  return { publish: false, reason: R.UNCHANGED_REOPEN, prior };
}
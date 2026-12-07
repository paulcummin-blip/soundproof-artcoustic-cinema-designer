/**
 * autoPublicationDecision
 * -----------------------
 * Pure decision: may the AUTOMATIC publication path send publishEngineering for
 * this version right now? It reads only durable evidence (the verified prior
 * publication and the identities stamped in its provenance) plus the current,
 * hydrated identities. No browser-local record is an authority here.
 *
 * It never changes a fingerprint, a calculation or a gate. A failed or
 * unverifiable read is not absence: the caller already stops on it.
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
  EXPLICIT: 'explicit-request',
  NO_VERIFIED_PRIOR: 'no-verified-prior-publication',
  LEGACY_PRIOR: 'legacy-prior-publication',
  UNSTAMPED_PRIOR: 'unstamped-prior-publication',
  INPUTS_CHANGED: 'engineering-inputs-changed',
  BASS_CHANGED: 'bass-evidence-changed',
  BASS_NOT_SETTLED: 'bass-not-settled',
  FACTS_NOT_HYDRATED: 'report-facts-not-hydrated',
  FACTS_CHANGED: 'report-facts-changed',
  UNCHANGED_REOPEN: 'unchanged-reopen',
});

/**
 * @param {object} p
 * @param {object} p.saved       durable read result
 * @param {string} p.projectId
 * @param {string} p.versionId
 * @param {boolean} p.explicit   a user-initiated publish request in this session
 * @param {{inputsFingerprint:string|null, reportFactsFingerprint:string|null,
 *          bassFingerprint:string|null, hydrated:boolean}} p.current
 * @param {(publication:object)=>boolean} p.isLegacy
 */
export function decideAutoPublication({ saved, projectId, versionId, explicit, current, isLegacy }) {
  const R = AUTO_PUBLICATION_REASON;
  if (saved?.readState !== 'success') return { publish: false, reason: R.READ_NOT_VERIFIED, prior: null };
  const prior = verifiedPriorPublication(saved, { projectId, versionId });
  if (explicit === true) return { publish: true, reason: R.EXPLICIT, prior };
  if (!prior) return { publish: true, reason: R.NO_VERIFIED_PRIOR, prior: null };
  if (typeof isLegacy === 'function' && isLegacy(prior)) return { publish: true, reason: R.LEGACY_PRIOR, prior };

  const stamp = prior.provenance || {};
  // Equivalence cannot be established for a publication that predates the stamp:
  // one verified republication writes it, and every later unchanged open reuses it.
  if (!stamp.engineering_inputs_fingerprint || !stamp.report_facts_fingerprint) {
    return { publish: true, reason: R.UNSTAMPED_PRIOR, prior };
  }
  if (!current?.inputsFingerprint || stamp.engineering_inputs_fingerprint !== current.inputsFingerprint) {
    return { publish: true, reason: R.INPUTS_CHANGED, prior };
  }
  if (!current.bassFingerprint) return { publish: false, reason: R.BASS_NOT_SETTLED, prior };
  if ((stamp.bass_fingerprint || null) !== current.bassFingerprint) {
    return { publish: true, reason: R.BASS_CHANGED, prior };
  }
  // Presentation facts are compared only once they are fully loaded, so a
  // temporary default is never read as a change.
  if (current.hydrated !== true) return { publish: false, reason: R.FACTS_NOT_HYDRATED, prior };
  if (stamp.report_facts_fingerprint !== current.reportFactsFingerprint) {
    return { publish: true, reason: R.FACTS_CHANGED, prior };
  }
  return { publish: false, reason: R.UNCHANGED_REOPEN, prior };
}
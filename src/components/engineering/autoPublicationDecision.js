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
  PRIOR_UNVERIFIED: 'prior-unverified-ambiguous-lookup',
  LEGACY_PRIOR: 'legacy-prior-publication',
  UNSTAMPED_PRIOR: 'unstamped-prior-publication',
  INPUTS_NOT_AVAILABLE: 'engineering-inputs-not-available',
  INPUTS_CHANGED: 'engineering-inputs-changed',
  BASS_CHANGED: 'bass-evidence-changed',
  BASS_NOT_SETTLED: 'bass-not-settled',
  FACTS_NOT_HYDRATED: 'report-facts-not-hydrated',
  FACTS_CHANGED: 'report-facts-changed',
  UNCHANGED_REOPEN: 'unchanged-reopen',
});

/**
 * Fail-closed publication decision. No write is requested until hydration,
 * the durable lookup and the current engineering inputs are all verified.
 * An ambiguous successful lookup (read succeeded and a publication is present
 * but does not verify) is NEVER treated as absence: overwriting it is what
 * could lose a real publication that is merely unverified. It fails closed;
 * an explicit manual publish still recovers.
 *
 * Order:
 *   1. unavailable lookup          → fail closed
 *   2. incomplete hydration        → fail closed (even for an explicit request)
 *   3. missing engineering inputs  → fail closed
 *   4. ambiguous verified-but-unverified prior → fail closed
 *   5. genuinely no prior          → publish (first publication / stale-pointer recovery)
 *   6. explicit request            → publish (only after 1-4 passed)
 *   7. legacy / unstamped / inputs / bass / facts comparisons
 *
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
  // 1. Unavailable lookup.
  if (saved?.readState !== 'success') return { publish: false, reason: R.READ_NOT_VERIFIED, prior: null };
  // 2. Incomplete hydration — never publish against unverified facts, even explicit.
  if (current?.hydrated !== true) return { publish: false, reason: R.FACTS_NOT_HYDRATED, prior: null };
  // 3. Missing engineering inputs — cannot establish equivalence or a change.
  if (!current?.inputsFingerprint) return { publish: false, reason: R.INPUTS_NOT_AVAILABLE, prior: null };

  const prior = verifiedPriorPublication(saved, { projectId, versionId });

  // 4. Ambiguous lookup: read succeeded, a publication is present and the version
  //    pointer names this publication, but it still does not verify
  //    (acknowledgement not durable/complete, version/identity mismatch, or no
  //    engineering_fingerprint). Do not treat this as absence and overwrite it —
  //    fail closed; an explicit manual publish still recovers. A stale or
  //    mismatched pointer (the publication is absent or the pointer names a
  //    different fingerprint) is NOT ambiguous: it is the recoverable state the
  //    server heals on the next publish, so it falls through to publish.
  const pointerConsistent = saved?.status === 'published'
    && !!saved?.publication
    && !!saved?.publication?.engineering_fingerprint
    && saved?.version?.published_fingerprint === saved?.publication?.engineering_fingerprint;
  if (!prior && pointerConsistent) {
    return { publish: false, reason: R.PRIOR_UNVERIFIED, prior: null };
  }

  // 6. Explicit request — only after hydration, inputs and lookup all verified.
  if (explicit === true) return { publish: true, reason: R.EXPLICIT, prior };

  // 5. Genuinely no prior publication (not_calculated or a stale pointer): publish.
  if (!prior) return { publish: true, reason: R.NO_VERIFIED_PRIOR, prior: null };
  if (typeof isLegacy === 'function' && isLegacy(prior)) return { publish: true, reason: R.LEGACY_PRIOR, prior };

  const stamp = prior.provenance || {};
  // Equivalence cannot be established for a publication that predates the stamp:
  // one verified republication writes it, and every later unchanged open reuses it.
  if (!stamp.engineering_inputs_fingerprint || !stamp.report_facts_fingerprint) {
    return { publish: true, reason: R.UNSTAMPED_PRIOR, prior };
  }
  if (stamp.engineering_inputs_fingerprint !== current.inputsFingerprint) {
    return { publish: true, reason: R.INPUTS_CHANGED, prior };
  }
  if (!current.bassFingerprint) return { publish: false, reason: R.BASS_NOT_SETTLED, prior };
  if ((stamp.bass_fingerprint || null) !== current.bassFingerprint) {
    return { publish: true, reason: R.BASS_CHANGED, prior };
  }
  if (!current.reportFactsFingerprint) return { publish: false, reason: R.FACTS_NOT_HYDRATED, prior };
  if (stamp.report_facts_fingerprint !== current.reportFactsFingerprint) {
    return { publish: true, reason: R.FACTS_CHANGED, prior };
  }
  return { publish: false, reason: R.UNCHANGED_REOPEN, prior };
}
// Only the bass status display consumes this. Report and publication gates
// keep the original identities. Re-check the receipt against this render's
// durable read, even if an old session acknowledgement is still visible.
export function bassDisplayEngineeringFingerprint(publication, attempt, projectId, versionId) {
  const live = publication?.fingerprint;
  const proof = publication?.reopen;
  if (!live || !proof?.prior || !projectId || !versionId || !publication?.preflight?.ready ||
      proof.publicationKey !== [projectId, versionId, live].join('::') ||
      attempt?.status !== 'acknowledged' || attempt.fingerprint !== proof.prior ||
      !publication.bassFingerprint || publication.bassFingerprint !== proof.currentIdentity?.bassFingerprint) return live;
  const decision = decideAutoPublication({ saved: publication.durable, projectId, versionId, current: proof.currentIdentity });
  return decision.reason === AUTO_PUBLICATION_REASON.UNCHANGED_REOPEN && decision.prior?.engineering_fingerprint === proof.prior
    ? proof.prior : live;
}

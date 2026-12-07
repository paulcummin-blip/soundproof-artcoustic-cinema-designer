/**
 * engineeringPublicationCompatibility.js (shared)
 * ------------------------------------------------
 * ADI-ARCH-01 Blocker 2: the bounded same-key compatibility write.
 *
 * A publication is immutable in its acoustic authority — engineering_summary,
 * parameter_index, engineering_fingerprint, published_at, engine/rp22/
 * algorithm versions. But two presentation facts are NOT acoustic authority and
 * may refresh on an UNCHANGED design without recalculation:
 *
 *   - provenance           (the durable stamps: engineering_inputs_fingerprint,
 *                          report_facts_fingerprint, bass_fingerprint)
 *   - report_snapshot      (priceData, project identity, roomElements/projector)
 *
 * When a publish arrives with the SAME engineering_fingerprint as an existing
 * publication, the existing-key branch may perform ONE compatibility write that
 * replaces ONLY those two fields, leaving every immutable field untouched. This
 * is how an unstamped legacy key receives the new stamps, and how a pricing-only
 * or projector-only change freezes new report facts using the existing bass
 * evidence with no acoustic calculation.
 *
 * Safety guard — authority compatibility:
 *   report_snapshot also carries placedSpeakers, seatingPositions and
 *   subwooferInstances, which the publication audit binds to the immutable
 *   engineering_summary. A compatibility write may only adopt an incoming
 *   report_snapshot whose authority-bound facts are IDENTICAL to the existing
 *   publication's. If they differ, the change is an acoustic change that
 *   requires a NEW engineering fingerprint (a new publication entry), never a
 *   same-key overwrite. The guard refuses such a write so immutable authority
 *   can never be silently overwritten; the caller reports a contract failure and
 *   the new fingerprint is published as a separate versioned entry, preserving
 *   historical readers.
 *
 * Pure: no entity access, no side effects. Used by publishEngineering and by
 * executable regression. Mirrors the report_snapshot shape defined by
 * buildFrozenReportProject (engineeringPublicationContract.js) and the report
 * snapshot published by useEngineeringPublicationEffect.
 */

const sameJson = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * The report_snapshot fields bound to immutable acoustic authority. A
 * compatibility write requires every one of these to be identical between the
 * existing publication and the incoming publication.
 */
const AUTHORITY_BOUND_REPORT_KEYS = [
  'placedSpeakers',
  'seatingPositions',
  'subwooferInstances',
];

/**
 * Whether an existing publication needs its stamps refreshed from the incoming
 * publication. True when the existing publication predates the stamps, OR when
 * either stamped identity differs. A null/missing incoming provenance means
 * nothing to stamp, so no compatibility write is needed.
 */
export function needsCompatibilityStamp(existing, incoming) {
  if (!existing || !incoming) return false;
  const incomingProvenance = incoming.provenance || null;
  if (!incomingProvenance || typeof incomingProvenance !== 'object') return false;
  const existingProvenance = existing.provenance || {};
  const incomingInputs = incomingProvenance.engineering_inputs_fingerprint || null;
  const incomingFacts = incomingProvenance.report_facts_fingerprint || null;
  if (!incomingInputs || !incomingFacts) return false;
  // Unstamped prior: existing predates the stamps → one republication stamps it.
  if (!existingProvenance.engineering_inputs_fingerprint || !existingProvenance.report_facts_fingerprint) {
    return true;
  }
  // Stamped prior: refresh only when a stamped identity actually differs.
  return existingProvenance.engineering_inputs_fingerprint !== incomingInputs
    || existingProvenance.report_facts_fingerprint !== incomingFacts;
}

/**
 * Whether the incoming report_snapshot is authority-compatible with the
 * existing publication — i.e. its acoustic-authority-bound facts are identical.
 * Only when this is true may a compatibility write adopt the incoming
 * report_snapshot. A missing incoming report_snapshot is compatible (the
 * compatibility write then refreshes provenance only).
 */
export function authorityCompatibleReportSnapshot(existing, incoming) {
  if (!existing || !incoming) return false;
  const existingReport = existing.report_snapshot || null;
  const incomingReport = incoming.report_snapshot || null;
  if (!incomingReport) return true;
  // No existing report_snapshot yet (legacy publication): the incoming report
  // is accepted as the first frozen report snapshot, provided its authority-
  // bound facts are internally present. The server's publication audit already
  // validates the incoming publication against its own report_snapshot, so a
  // contract-passing incoming publication is internally consistent.
  if (!existingReport) return true;
  for (const key of AUTHORITY_BOUND_REPORT_KEYS) {
    if (!sameJson(existingReport[key], incomingReport[key])) return false;
  }
  return true;
}

/**
 * Apply the bounded compatibility write. Returns a NEW publication object that
 * is the existing publication with ONLY provenance and report_snapshot replaced
 * by the incoming values. Every immutable field — engineering_summary,
 * parameter_index, engineering_fingerprint, published_at, engine_version,
 * rp22_version, algorithm_version, publication_reason, schema_version,
 * publication_contract_version, bass_evidence — is preserved from the existing
 * publication untouched.
 *
 * Returns null when the incoming report_snapshot is not authority-compatible
 * (the change requires a new fingerprint, not a same-key overwrite).
 *
 * `published_at` is deliberately NOT bumped: a compatibility write is not a new
 * publication event. The publication's issued-at authority for historical
 * readers is unchanged.
 */
export function applyCompatibilityStamp(existing, incoming) {
  if (!existing || !incoming) return null;
  if (!authorityCompatibleReportSnapshot(existing, incoming)) return null;
  const incomingProvenance = (incoming.provenance && typeof incoming.provenance === 'object')
    ? incoming.provenance
    : existing.provenance || null;
  const incomingReport = (incoming.report_snapshot && typeof incoming.report_snapshot === 'object')
    ? incoming.report_snapshot
    : existing.report_snapshot || null;
  return {
    ...existing,
    provenance: incomingProvenance,
    report_snapshot: incomingReport,
  };
}

/**
 * Classify a same-key compatibility request for the publish handler.
 * Returns one of:
 *   - { kind: 'none' }                      no stamp refresh needed
 *   - { kind: 'compatibility', publication } safe compatibility write
 *   - { kind: 'authority_conflict' }        report facts would overwrite immutable
 *                                          authority; refuse (new fingerprint required)
 */
export function classifyCompatibilityWrite(existing, incoming) {
  if (!needsCompatibilityStamp(existing, incoming)) return { kind: 'none' };
  if (!authorityCompatibleReportSnapshot(existing, incoming)) {
    return { kind: 'authority_conflict' };
  }
  const merged = applyCompatibilityStamp(existing, incoming);
  if (!merged) return { kind: 'authority_conflict' };
  return { kind: 'compatibility', publication: merged };
}

/**
 * Verify a same-key compatibility write read back the EXACT intended stamp and
 * the intended report_snapshot. Finding the publication by the (unchanged)
 * fingerprint is not sufficient: the old publication can satisfy the standard
 * completeness audit while the intended provenance stamp or report-facts refresh
 * never persisted. A false result is an uncertain write — the caller must never
 * report durable on the strength of the old entry, and a shared admitted save is
 * left pending for recovery rather than settled.
 *
 * The existing immutable publication identity (engineering_fingerprint,
 * published_at, engineering_summary, parameter_index) is preserved by the
 * compatibility write, so previously issued artifacts that already captured
 * their own frozen snapshot keep their frozen authority unchanged; this
 * verification only guards that the intended compatible metadata refresh
 * landed on the existing entry.
 *
 * Pure: no I/O. Used by publishEngineering's fresh-readback acknowledgement.
 */
export function verifyCompatibilityReadback(intended, stored) {
  if (!intended || !stored) return false;
  const intent = publicationIntent(intended);
  if (!intent) return false;
  return matchesPublicationIntent(intent, stored);
}

// Stable string digest (cyrb53) of the canonical JSON of a value. Carries the
// intended report_snapshot inside an admitted save plan without duplicating it.
function digestJson(value) {
  const str = JSON.stringify(value ?? null);
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${str.length}:${(h2 >>> 0).toString(16)}${(h1 >>> 0).toString(16)}`;
}

/**
 * The intended publication identity carried by an admitted save plan: both
 * provenance stamps plus a digest of the intended report_snapshot. Null for an
 * intended publication with no provenance (legacy, unstamped); recovery then
 * keeps the key-only behaviour and can never confirm a stamped update.
 */
export function publicationIntent(intended) {
  const provenance = intended?.provenance;
  if (!provenance || typeof provenance !== 'object') return null;
  return {
    engineering_inputs_fingerprint: provenance.engineering_inputs_fingerprint ?? null,
    report_facts_fingerprint: provenance.report_facts_fingerprint ?? null,
    report_snapshot_digest: digestJson(intended.report_snapshot),
  };
}

/**
 * The single criterion for "the intended publication is durably stored": both
 * stamps equal and the stored report_snapshot matches the intended digest. Used
 * by direct write confirmation (verifyCompatibilityReadback) and by interrupted
 * save recovery (pendingOutcome) so both reach the same conclusion.
 */
export function matchesPublicationIntent(intent, stored) {
  if (!intent || !stored) return false;
  const sp = stored.provenance || null;
  // Normalize absent stored stamps to null before the exact comparisons, the
  // same way publicationIntent normalizes absent intended stamps to null. A
  // legacy record carries only bass_fingerprint (or no stamps at all): its
  // engineering_inputs_fingerprint / report_facts_fingerprint read as undefined
  // and must compare equal to the null intent stamps, not mismatch.
  const storedInputs = (sp && sp.engineering_inputs_fingerprint) ?? null;
  const storedFacts = (sp && sp.report_facts_fingerprint) ?? null;
  if (storedInputs !== intent.engineering_inputs_fingerprint) return false;
  if (storedFacts !== intent.report_facts_fingerprint) return false;
  return digestJson(stored.report_snapshot) === intent.report_snapshot_digest;
}
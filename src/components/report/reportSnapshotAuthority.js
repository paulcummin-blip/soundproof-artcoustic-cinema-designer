/**
 * reportSnapshotAuthority.js
 * --------------------------
 * Per-report-type saved report snapshots.
 *
 * ONE saved report per project version and report type — Visual Report,
 * Technical Report, System Design Summary. A report is saved against the project
 * version when it is generated and overwritten in place when it is regenerated.
 * Reopening restores the saved report while the source fingerprints it was
 * generated from still match; when a source input has moved on, the saved report
 * stays visible and is marked as generated before the latest changes, with
 * Regenerate offered. A saved report is never blanked.
 *
 * What a snapshot stores
 *   - the identity of the authority it was generated from (the published
 *     engineering publication key, the bass assessment fingerprint, the
 *     seating-priority fingerprint)
 *   - the report's frozen presentation inputs and the page inventory generated
 *   - generated_at / generated_by / schema version / status
 *
 * What a snapshot never stores
 *   Every engineering value. Each number in the saved report is read back from
 *   the immutable published engineering publication the payload points at, so a
 *   saved report remains a consumer of the ONE engineering authority instead of
 *   becoming a second copy of it.
 *
 * Pure: no React, no network, no recalculation, no re-grading.
 */

export const REPORT_SNAPSHOT_SCHEMA_VERSION = 1;

export const REPORT_SNAPSHOT_TYPE = Object.freeze({
  /** The consolidated Project Report — the whole engineering document. */
  PROJECT: 'project',
  /** Legacy Visual Report identity. No longer written; read for history only. */
  VISUAL: 'visual',
  TECHNICAL: 'technical',
  SYSTEM_DESIGN_SUMMARY: 'system_design_summary',
});

export const REPORT_SNAPSHOT_STATUS = Object.freeze({
  /** No saved report exists for this project version and report type. */
  NONE: 'none',
  /** The saved report matches the project as it stands. */
  CURRENT: 'current',
  /** The design changed after this report was generated. */
  STALE: 'stale',
});

/**
 * The source inputs a saved report is judged against. Each is compared only when
 * both sides state it — a fingerprint that cannot be read never manufactures
 * staleness.
 */
export const SNAPSHOT_FINGERPRINT_KEYS = Object.freeze([
  'engineeringFingerprint',
  'calculationFingerprint',
  'seatPriorityFingerprint',
]);

const FINGERPRINT_LABEL = {
  engineeringFingerprint: 'The design',
  calculationFingerprint: 'The bass assessment',
  seatPriorityFingerprint: 'The seating priorities',
};

function asText(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Human label for a report type. */
export function reportTypeLabel(reportType) {
  switch (reportType) {
    case REPORT_SNAPSHOT_TYPE.PROJECT: return 'Technical Report';
    case REPORT_SNAPSHOT_TYPE.VISUAL: return 'Visual Report';
    case REPORT_SNAPSHOT_TYPE.TECHNICAL: return 'Technical Report';
    case REPORT_SNAPSHOT_TYPE.SYSTEM_DESIGN_SUMMARY: return 'System Design Summary';
    default: return 'Report';
  }
}

/** Normalise a partial fingerprint set into the canonical three-key shape. */
export function buildSourceFingerprints(input = {}) {
  const source = (input && typeof input === 'object') ? input : {};
  return {
    engineeringFingerprint: asText(source.engineeringFingerprint),
    calculationFingerprint: asText(source.calculationFingerprint),
    seatPriorityFingerprint: asText(source.seatPriorityFingerprint),
  };
}

/**
 * The fingerprints a report is SAVED with.
 *
 * The version's published engineering fingerprint is the one fingerprint the
 * version pointer holds, and the one proposal readiness compares against, so it
 * fills the engineering key whenever the handoff supplied none (a report
 * generated from a browser handoff carries only the bass fingerprint). A version
 * with no publication keeps null, so staleness is never manufactured from a
 * fingerprint that does not exist.
 */
export function buildSavedSourceFingerprints({ currentFingerprints = null, publishedFingerprint = null } = {}) {
  const current = buildSourceFingerprints(currentFingerprints);
  return buildSourceFingerprints({
    ...current,
    engineeringFingerprint: current.engineeringFingerprint || asText(publishedFingerprint) || null,
  });
}

/**
 * Compose the fingerprints describing the project AS IT STANDS NOW, from the
 * published authority plus the live seat-priority indicator. One implementation
 * so every report judges staleness the same way.
 */
export function currentSourceFingerprints({ authoritySnapshot = null, engineeringSummary = null, liveSeatPriorityFingerprint = null } = {}) {
  return buildSourceFingerprints({
    engineeringFingerprint: authoritySnapshot?.engineeringFingerprint || null,
    calculationFingerprint: authoritySnapshot?.calculationFingerprint || null,
    seatPriorityFingerprint:
      asText(liveSeatPriorityFingerprint)
      || asText(engineeringSummary?.seatPriorityFingerprint),
  });
}

/**
 * Compare the fingerprints a saved report was generated from against the ones
 * read now.
 * @returns {{changed: string[], compared: string[]}}
 */
export function compareSourceFingerprints(saved, current) {
  const savedFp = buildSourceFingerprints(saved);
  const currentFp = buildSourceFingerprints(current);
  const changed = [];
  const compared = [];

  for (const key of SNAPSHOT_FINGERPRINT_KEYS) {
    const before = savedFp[key];
    const now = currentFp[key];
    if (!before || !now) continue;
    compared.push(key);
    if (before !== now) changed.push(key);
  }

  return { changed, compared };
}

/**
 * Whether a saved report can be restored: it must carry a payload and be written
 * under the current payload generation. A payload from another generation is
 * never rendered as a current report.
 */
export function isSnapshotRestorable(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return false;
  if (Number(snapshot.report_schema_version) !== REPORT_SNAPSHOT_SCHEMA_VERSION) return false;
  const payload = snapshot.payload;
  return !!payload && typeof payload === 'object' && !Array.isArray(payload) && Object.keys(payload).length > 0;
}

/**
 * Resolve the saved report's status against the project as it stands now.
 * @returns {{restorable: boolean, status: string, changedKeys: string[],
 *            generatedAt: string|null, generatedBy: string|null}}
 */
/**
 * Whether opening a report should write the proposal evidence it carries none
 * of. Only ever true for a snapshot the project has NOT moved past — a report
 * whose source changed is never re-frozen automatically — and never true for a
 * report that already carries evidence, which only Regenerate may overwrite.
 */
export function shouldRefreshEvidence({ saved = null, status = null, hasEvidence = false } = {}) {
  if (hasEvidence) return false;
  if (!saved) return status === REPORT_SNAPSHOT_STATUS.NONE;
  return status === REPORT_SNAPSHOT_STATUS.CURRENT;
}

export function resolveSnapshotStatus({
  saved = null,
  currentFingerprints = null,
  // Stated by the caller from the two publications' own frozen physical facts
  // (designIdentityComparison): the version's engineering publication moved past
  // this saved report WITHOUT the design changing.
  presentationOnlyMove = false,
} = {}) {
  if (!isSnapshotRestorable(saved)) {
    return {
      restorable: false,
      status: REPORT_SNAPSHOT_STATUS.NONE,
      changedKeys: [],
      presentationOnlyMove: false,
      generatedAt: null,
      generatedBy: null,
    };
  }

  const { changed } = compareSourceFingerprints(saved.source_fingerprints, currentFingerprints);

  // A move of the engineering publication ALONE, with the version's physical
  // design stated identically on both sides, is a presentation move: a display
  // or wording authority revision, not a design change. The saved report states
  // the design it always stated, so it is not out of date and nothing is asked
  // of the designer. A bass or seating-priority change is never excused this way.
  const excused = presentationOnlyMove === true
    && changed.length > 0
    && changed.every((key) => key === 'engineeringFingerprint');
  const effectiveChange = excused ? [] : changed;

  return {
    restorable: true,
    status: effectiveChange.length > 0 ? REPORT_SNAPSHOT_STATUS.STALE : REPORT_SNAPSHOT_STATUS.CURRENT,
    changedKeys: effectiveChange,
    presentationOnlyMove: excused,
    generatedAt: saved.generated_at || null,
    generatedBy: saved.generated_by || null,
  };
}

/** The one-saved-report key: project version + report type. */
export function snapshotIdentityKey({ projectId, versionId, reportType }) {
  return `${projectId || ''}::${versionId || ''}::${reportType || ''}`;
}

/** Plain-English names for the source inputs that changed. */
export function describeChangedFingerprints(changedKeys) {
  return (Array.isArray(changedKeys) ? changedKeys : [])
    .map((key) => FINGERPRINT_LABEL[key])
    .filter(Boolean);
}

/** One sentence stating what moved on since the report was generated. */
export function buildStaleSentence(changedKeys) {
  const labels = describeChangedFingerprints(changedKeys);
  if (labels.length === 0) {
    return 'This report was generated before the latest changes to this project.';
  }
  const lower = (label) => label.charAt(0).toLowerCase() + label.slice(1);
  if (labels.length === 1) {
    return `${labels[0]} changed after this report was generated.`;
  }
  // Only the first named input is capitalised, so the sentence reads as prose.
  const head = labels.slice(0, -1).map((label, index) => (index === 0 ? label : lower(label))).join(', ');
  return `${head} and ${lower(labels[labels.length - 1])} changed after this report was generated.`;
}

/**
 * The report's own payload. Carries the publication it was generated from, the
 * frozen presentation inputs and the page inventory — never an engineering value.
 */
export function buildSnapshotPayload({ engineeringFingerprint = null, presentation = null, pages = null, narrativeNotEnabled = false } = {}) {
  const given = (presentation && typeof presentation === 'object') ? presentation : {};
  const subs = Array.isArray(given.subwooferInstances) ? given.subwooferInstances : null;

  return {
    engineeringFingerprint: asText(engineeringFingerprint),
    presentation: {
      showAsdr: given.showAsdr !== false,
      priceData: given.priceData ?? null,
      seatingCount: Array.isArray(given.seatingPositions) ? given.seatingPositions.length : null,
      speakerCount: Array.isArray(given.placedSpeakers) ? given.placedSpeakers.length : null,
      subwooferCount: subs ? subs.filter((sub) => sub && sub.enabled !== false).length : null,
      dolbyLayout: given.dolbyLayout ?? null,
    },
    pages: Array.isArray(pages)
      ? pages
        .map((page) => ({
          id: page?.id ?? null,
          category: page?.category ?? null,
        }))
        .filter((page) => !!page.id)
      : [],
    // When the ADI writer was not enabled for the login that issued this
    // report, the narrative is optional: the report was legitimately issued
    // without one. The marker lets a later reopen in a fresh session recognise
    // the optional state without calling the backend, while genuine writer
    // failures (which never carry the marker) stay fail-closed.
    ...(narrativeNotEnabled === true ? { narrative_not_enabled: true } : {}),
  };
}

/**
 * Build the record written to the database. Always `status: current` at write
 * time — regeneration is what makes a report current again.
 */
export function buildSnapshotRecord({
  projectId,
  versionId,
  accountId,
  reportType,
  sourceFingerprints,
  generatedBy = null,
  payload,
  generatedAt = null,
}) {
  const at = asText(generatedAt) || new Date().toISOString();
  return {
    project_id: projectId || null,
    version_id: versionId || null,
    account_id: accountId || null,
    report_type: reportType || null,
    report_schema_version: REPORT_SNAPSHOT_SCHEMA_VERSION,
    source_fingerprints: buildSourceFingerprints(sourceFingerprints),
    generated_at: at,
    generated_by: asText(generatedBy),
    status: REPORT_SNAPSHOT_STATUS.CURRENT,
    status_reason: null,
    status_updated_at: at,
    payload: (payload && typeof payload === 'object') ? payload : {},
  };
}
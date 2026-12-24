/**
 * versionedEngineeringAuthority.js
 * --------------------------------
 * The ONE version-scoped engineering authority reader.
 *
 * THE DURABLE AUTHORITY (what "is this calculated?" means):
 *   ProjectVersion.published_fingerprint
 *   ProjectAnalysisCache.engineering_publications["eng:v1:…"]
 *   read back through the readPublishedEngineering backend function.
 *
 * THE BROWSER HANDOFF (an optimisation only):
 *   designReviewHandoff.js — same-window map / localStorage. Fast, and fresher
 *   within the session that calculated the design, but session-scoped. It must
 *   never be the reason a consumer reports "not calculated".
 *
 * ── IDENTITY WARNING ──────────────────────────────────────────────────────
 * The frozen proposal snapshot labels the BASS fingerprint as
 * "engineeringFingerprint" (see snapshotIdentity.js). The durable publication
 * key is the FULL engineering fingerprint ("eng:v1:…"). They are DIFFERENT
 * identities under a similar name. Never compare one against the other.
 *
 * Pure logic + one network read. No React, no recalculation, no re-grading.
 */

import { invalidateProjectVersionRead, invalidateProjectAnalysisCacheRead } from '@/components/state/projectReadCache';
import { isExplicitNotApplicable } from '../../../shared/assessmentTerminal.js';
import { getSharedReadContext, isSharedProject } from '@/components/state/sharedProjectStore';
import { base44 } from '@/api/base44Client';
import { reportClientFailure } from '@/components/systemHealth/clientExperienceMonitor';
import { readDesignReviewHandoff } from '@/components/state/designReviewHandoff';
import {
  stampFixedParameterAuthority,
  stampFixedParameterAuthoritySnapshot,
} from './fixedParameterAuthority';

export const ENGINEERING_AUTHORITY_STATE = Object.freeze({
  /** A durable publication exists for this version. */
  PUBLISHED_CURRENT: 'PUBLISHED_CURRENT',
  /** The version pointer references a publication that is missing/cleared. */
  PUBLISHED_STALE: 'PUBLISHED_STALE',
  /** No durable publication, but a browser handoff result exists. */
  LOCAL_ONLY: 'LOCAL_ONLY',
  /** Neither durable publication nor local result. */
  NOT_CALCULATED: 'NOT_CALCULATED',
  /** The saved authority exists or may exist, but the read itself failed. */
  READ_FAILED: 'READ_FAILED',
});

const asObject = (value) =>
  (value && typeof value === 'object' && !Array.isArray(value) ? value : null);
const asArray = (value) => (Array.isArray(value) ? value : []);

/** The single published engineering summary carried by a handoff/durable snapshot. */
export function extractEngineeringSummary(snapshot) {
  return snapshot?.engineeringSummary ?? snapshot?.rating?.engineeringSummary ?? null;
}

export function isAuthorityAvailable(state) {
  return state === ENGINEERING_AUTHORITY_STATE.PUBLISHED_CURRENT
    || state === ENGINEERING_AUTHORITY_STATE.LOCAL_ONLY;
}

const durablePublicationReads = new Map();
let publicationReadContext = null;
const pendingPublicationReads = new Set();
// A transport failure is not a durable answer for the rest of the session.
// Share the whole attempt (including the retry) across concurrent readers.
const failedReadUntil = new WeakMap();
// Administrative session trace. No customer data, response bodies or credentials.
const checks = [];
export const recentEngineeringChecks = () => checks.slice();
function noteCheck(result,stage,status,upstream) {
  checks.unshift({at:Date.now(),result,stage,status,upstream});
  if(checks.length>32)checks.pop();
}
function upstreamStatus(error) {
  const n=Number(error?.response?.data?.upstream_status);
  return Number.isInteger(n)&&n>=400&&n<=599?n:null;
}
function failedStage(error) {
  const stage=error?.response?.data?.stage;
  return ['account','design','shared_access','evidence','verification'].includes(stage)?stage:'transport';
}
function transientReadError(error) {
  const status = Number(error?.response?.status ?? error?.status);
  const upstream=upstreamStatus(error);
  if (upstream && upstream<500 && upstream!==408) return false;
  if (status) return [408, 500, 502, 503, 504].includes(status);
  return ['ERR_NETWORK', 'ETIMEDOUT', 'ECONNABORTED'].includes(error?.code)
    || /^(failed to fetch|network error|load failed|networkerror when attempting to fetch resource)\.?$/i.test(error?.message || '');
}
const publicationReaders = new Map();
let durablePublicationReadCount = 0;

const publicationReadKey = (projectId, versionId, engineeringFingerprint = null) =>
  `${String(projectId || '')}::${String(versionId || '')}::${String(engineeringFingerprint || 'current')}`;

function publishReadDiagnostics() {
  if (typeof window !== 'undefined') {
    window.__SP_AUTHORITY_READ_DIAGNOSTICS__ = {
      readPublishedEngineering: durablePublicationReadCount,
    };
    document.documentElement.dataset.spAuthorityReads = JSON.stringify({
      readPublishedEngineering: durablePublicationReadCount,
    });
  }
}

/**
 * Read the durable Published Engineering Authority for a version.
 * All consumers share one session-scoped promise. Failures are cached as an
 * explicit read_failed result for a short cooldown, so React remounts cannot create a retry storm or
 * mislabel a platform/network failure as "not calculated".
 */
export function fetchDurablePublication(
  projectId,
  versionId,
  { force = false, engineeringFingerprint = null, joinPending = false } = {},
) {
  if (!projectId || !versionId) {
    return Promise.resolve({
      publication: null,
      status: 'not_calculated',
      version: null,
      readState: 'success',
      error: null,
    });
  }

  const scoped = isSharedProject(projectId);
  const context = getSharedReadContext();
  if (publicationReadContext?.identity !== context.identity) durablePublicationReads.clear();
  if (publicationReadContext !== context) {
    for (const key of durablePublicationReads.keys()) {
      if (key.startsWith("shared::")) durablePublicationReads.delete(key);
    }
    publicationReadContext = context;
  }
  const key = (scoped ? "shared::" : "") + publicationReadKey(projectId, versionId, engineeringFingerprint);
  const existing = durablePublicationReads.get(key);
  if (existing && ((!force && Date.now() < (failedReadUntil.get(existing) ?? Infinity))
      || (joinPending && pendingPublicationReads.has(existing)))) return existing;

  let interrupted=null;
  const read = (async () => {
    try {
      const request = () => {
        durablePublicationReadCount += 1;
        publishReadDiagnostics();
        return base44.functions.invoke('readPublishedEngineering', {
          project_id: projectId,
          version_id: versionId,
          ...(engineeringFingerprint ? { engineering_fingerprint: engineeringFingerprint } : {}),
        });
      };
      let response;
      try {
        response = await request();
      } catch (error) {
        // Only the passive, current-version read. Never retry a denial, 429,
        // explicit verification, historical snapshot or ambiguous evidence.
        if (force || engineeringFingerprint || !transientReadError(error)) throw error;
        interrupted=error;
        await new Promise(resolve => setTimeout(resolve, 650));
        const latest = getSharedReadContext();
        if (durablePublicationReads.get(key) !== read || context.identity !== latest.identity
          || scoped !== isSharedProject(projectId) || (scoped && context !== latest)) throw error;
        response = await request();
      }
      const activeContext = getSharedReadContext();
      if (context.identity !== activeContext.identity || (scoped && context !== activeContext)
          || scoped !== isSharedProject(projectId)) {
        throw new Error('The engineering evidence access context changed.');
      }
      const data = response?.data || response || null;
      if (!data || data.error || !['published','not_calculated','stale'].includes(data.status)
          || (data.status==='published') !== Boolean(data.publication)
          || (data.version?.id && data.version.id!==versionId)) {
        throw new Error(data?.message || data?.error || 'Saved engineering results could not be read.');
      }
      const evidenceState = ['missing','design_changed','ownership_conflict','selection_conflict','incomplete'].includes(data.evidence_state)
        ? data.evidence_state : data.status;
      if(interrupted || data.status==='stale') noteCheck(evidenceState,interrupted?failedStage(interrupted):'verification',
        interrupted?.response?.status || interrupted?.status || null, upstreamStatus(interrupted));
      if(interrupted) checks[0].recovered=true;
      return {
        evidenceState, recovered: !!interrupted,
        publication: data.publication || null,
        status: data.status || 'not_calculated',
        version: data.version || null,
        acknowledgement: data.acknowledgement || null,
        // Call-owned identity: historical reports request their frozen publication.
        requestedEngineeringFingerprint: engineeringFingerprint || null,
        readState: 'success',
        error: null,
      };
    } catch (error) {
      const message = error?.message || 'Saved engineering results could not be read.';
      const upstream=upstreamStatus(error);
      const status=Number(error?.response?.status ?? error?.status)||null;
      const stage=failedStage(error);
      noteCheck(upstream===429||status===429?'rate_limited':status===403||status===401?'access':status===409?'selection_conflict':'unavailable',stage,status,upstream);
      if ((!status || status===408 || status>=500) && upstream!==429 && typeof reportClientFailure==='function') {
        reportClientFailure({code:'DATA_REQUEST_FAILED',operation:'function:readPublishedEngineering',projectId,versionId,
          http_status:status,detail:'Saved evidence read failed at '+stage+'. Upstream '+(upstream||'unknown')+'. Attempts '+(interrupted?2:1)+'.'});
      }
      return {
        publication: null,
        status: 'read_failed',
        upstreamStatus:upstream, stage,
        version: null,
        readState: 'failed',
        httpStatus: error?.response?.status ?? error?.status ?? null,
        error: message,
      };
    }
  })();

  durablePublicationReads.set(key, read);
  pendingPublicationReads.add(read);
  read.then(result => {
    pendingPublicationReads.delete(read);
    if (result.readState === 'failed') {
      const cooldown = (result.httpStatus === 429 || result.upstreamStatus === 429) ? 60000 : 10000;
      failedReadUntil.set(read, Date.now() + cooldown);
    } else if (!engineeringFingerprint && existing && failedReadUntil.has(existing)
        && durablePublicationReads.get(key) === read) {
      // Other mounted panels may still be showing the failed attempt.
      notifyDurablePublicationReaders(projectId, versionId, read);
    }
  }, () => pendingPublicationReads.delete(read));
  return read;
}

export function invalidateDurablePublicationRead(projectId, versionId, engineeringFingerprint = null) {
  const key = publicationReadKey(projectId, versionId, engineeringFingerprint);
  durablePublicationReads.delete(key);
  durablePublicationReads.delete("shared::" + key);
}
export function subscribeDurablePublication(projectId, versionId, listener) {
  const key = publicationReadKey(projectId, versionId);
  const set = publicationReaders.get(key) || new Set();
  set.add(listener); publicationReaders.set(key, set);
  return () => { set.delete(listener); if (!set.size) publicationReaders.delete(key); };
}
/** Only called after server acknowledgement of the stored version publication. */
export function refreshEngineeringPublicationReaders(projectId, versionId, handoff = null) {
  invalidateDurablePublicationRead(projectId, versionId);
  // Only the publisher can supply a response audited against stored evidence.
  // Geometry still reloads. Historical, forced and controlled reads stay separate.
  if (handoff && handoff.context === getSharedReadContext() &&
      handoff.context === publicationReadContext && !isSharedProject(projectId)) {
    durablePublicationReads.set(publicationReadKey(projectId, versionId), Promise.resolve(handoff.result));
  }
  invalidateProjectVersionRead(versionId);
  invalidateProjectAnalysisCacheRead(projectId, versionId);
  notifyDurablePublicationReaders(projectId, versionId);
}

export function notifyDurablePublicationReaders(projectId, versionId, recoveredRead = null) {
  for (const listener of publicationReaders.get(publicationReadKey(projectId, versionId)) || []) listener(recoveredRead);
}

/**
 * Rebuild the compatibility rating envelope from the published engineering
 * summary. The summary already carries the canonical Design Rating
 * (designRating.rating / scopedRatings / seatDesignRatings) — this is a
 * re-shaping of published values, never a recalculation.
 */
export function buildRatingEnvelope(engineeringSummary) {
  const designRating = engineeringSummary?.designRating;
  if (!designRating?.rating) return null;
  return {
    ...designRating.rating,
    scopedRatings: designRating.scopedRatings,
    seatDesignRatings: designRating.seatDesignRatings,
    seatDesignPerformanceIndexById: designRating.seatDesignPerformanceIndexById,
    seatLevels: designRating.seatLevels,
    seatPriorityFingerprint: engineeringSummary.seatPriorityFingerprint,
    p19SeatAuthority: engineeringSummary.p19SeatAuthority ?? null,
    engineeringSummary,
  };
}

/**
 * Assemble a handoff-shaped snapshot from a durable publication.
 *
 * Sources (no recalculation):
 *   - engineering summary / rating  → the durable publication
 *   - report payload (analysisResult, priceData, seats, speakers, screen)
 *     → the publication's optional report_snapshot, else design_state
 *
 * Returning the SAME shape the browser handoff publishes means every existing
 * consumer works unchanged, whether the result came from the DB or the browser.
 */
export function buildDurableSnapshot({ projectId, versionId, publication, designState }) {
  // RP22 P8 is a fixed Sound Proof product rule. Stamping it here means a
  // publication made before the rule was wired still reports Level 4 / "No",
  // never a dash. A publication that already carries it is returned untouched.
  const publishedSummary = publication?.engineering_summary || null;
  const engineeringSummary = publishedSummary ? {
    ...publishedSummary,
    publication_contract_version: publication.publication_contract_version,
    parameter_index: publication.parameter_index,
    reportAuthority: {
      authority_fingerprint: publication.engineering_fingerprint,
      authority_timestamp: publication.published_at,
      source_type: 'durable-engineering-publication',
    },
  } : null;
  if (!engineeringSummary) return null;

  const ds = asObject(designState) || {};
  const report = asObject(publication?.report_snapshot) || {};

  return {
    source: 'db-publication',
    projectId,
    versionId,
    // FULL engineering fingerprint — the publication key. NEVER compare this
    // against calculationFingerprint (which is the bass fingerprint).
    engineeringFingerprint: publication?.engineering_fingerprint || null,
    calculationFingerprint: publication?.provenance?.bass_fingerprint || null,
    publishedAt: publication?.published_at || null,
    showAsdr: report.showAsdr !== false,
    engineeringSummary,
    rating: report.rating || buildRatingEnvelope(engineeringSummary),
    p19SeatAuthority:
      report.p19SeatAuthority ?? engineeringSummary.p19SeatAuthority ?? null,
    seatDesignRatings: report.seatDesignRatings ?? null,
    // Recommendations are live-settlement only and never persisted.
    recommendations: null,
    analysisResult: report.analysisResult || null,
    seatingPositions: report.seatingPositions || asArray(ds.seating_positions),
    placedSpeakers: report.placedSpeakers || asArray(ds.selected_speakers),
    subwooferInstances: report.subwooferInstances || asArray(ds.subwooferInstances),
    dolbyLayout: report.dolbyLayout || ds.dolby_config || null,
    priceData: report.priceData || null,
  };
}

/**
 * Classify the authority state from the durable read and the local handoff.
 * `stale` / `missing` durable data must never be collapsed into
 * NOT_CALCULATED when a local result exists.
 */
export function classifyAuthorityState({ durable, localSnapshot }) {
  if (durable?.status === 'read_failed') return ENGINEERING_AUTHORITY_STATE.READ_FAILED;
  if (durable?.publication) return ENGINEERING_AUTHORITY_STATE.PUBLISHED_CURRENT;
  if (durable?.status === 'stale') return ENGINEERING_AUTHORITY_STATE.PUBLISHED_STALE;
  if (extractEngineeringSummary(localSnapshot)) return ENGINEERING_AUTHORITY_STATE.LOCAL_ONLY;
  return ENGINEERING_AUTHORITY_STATE.NOT_CALCULATED;
}

/**
 * Compose the authoritative snapshot.
 *
 * Payload preference: the live same-window handoff when it carries a summary
 * (it is the same producer and is fresher inside the calculating session),
 * otherwise the durable publication. Existence is decided by the durable read
 * first, so an empty browser store can never manufacture "not calculated".
 */
/**
 * Whether a summary states the complete published bass authority: room/RSP
 * results P14/P18/P19 plus at least one genuinely scored P20 seat row.
 *
 * A summary assembled while the completed bass authority was still settling
 * carries the RP22 parameters but no bass. That partial summary must never be
 * preferred over a saved snapshot that does state them: preferring it is what
 * made a reopened report render empty P18/P19 boxes from a saved report that
 * held the values.
 */
export function statesBassResultEntry(entry) {
  if (!entry || typeof entry !== 'object') return false;
  // A blank result carries value: null, and null/blank must never become zero.
  const raw = entry.value ?? entry.rawValue;
  if (raw !== null && raw !== undefined && raw !== '') {
    const numeric = Number(raw);
    if (Number.isFinite(numeric)) return true;
  }
  const formatted = typeof entry.formatted === 'string'
    ? entry.formatted.trim()
    : (typeof entry.valueText === 'string' ? entry.valueText.trim() : '');
  return formatted.length > 0
    && formatted !== '—'
    && formatted.toUpperCase() !== 'N/A'
    && formatted.toUpperCase() !== 'NOT CALCULATED';
}

export function statesBassAuthority(summary) {
  const results = summary?.roomResultsByParameter;
  if (!results || typeof results !== 'object' || Array.isArray(results)) return false;

  // P14, P18 and the RSP-scoped P19 must all be stated. "Some bass exists" is
  // not enough: that test allowed P14/P18 to conceal a missing P19 forever.
  const roomResultsComplete = [14, 18, 19].every((id) => (
    statesBassResultEntry(results[id] ?? results[String(id)])
  ));

  // P20 is seat-scoped. A real zero is valid only when the row is explicitly
  // scored; placeholder ±0.0 rows published before bass restore are not.
  const p20Rows = summary?.project?.reportCounts?.seatResultsByParameter?.p20;
  const p20Complete = isExplicitNotApplicable(summary?.parameterAuthority?.p20) || Array.isArray(p20Rows) && p20Rows.some((row) => (
    row?.status === 'scored'
    && statesBassResultEntry({ value: row?.value, formatted: row?.valueFormatted })
  ));

  return roomResultsComplete && p20Complete;
}

export function composeAuthoritySnapshot({ localSnapshot, durableSnapshot, finalReport = false }) {
  // A browser handoff is preview-only, even when its fingerprints happen to match.
  if (finalReport) return durableSnapshot || null;
  const localSummary = extractEngineeringSummary(localSnapshot);
  const durableSummary = extractEngineeringSummary(durableSnapshot);

  // The saved snapshot wins over a partial transient one. A handoff published
  // while bass was still settling has no bass results, while the saved report
  // does — restoring the saved one is the whole point of the authority.
  if (durableSummary && statesBassAuthority(durableSummary) && !statesBassAuthority(localSummary)) {
    return stampFixedParameterAuthoritySnapshot(durableSnapshot);
  }

  const localHasSummary = !!localSummary;
  // Stamped on the way out, so a browser handoff stored before the P8 rule
  // existed also reports Level 4 / "No" instead of a dash. An already-stamped
  // summary is returned by identity, so this costs nothing on a fresh result.
  if (localHasSummary) return stampFixedParameterAuthoritySnapshot(localSnapshot);
  return stampFixedParameterAuthoritySnapshot(durableSnapshot || localSnapshot || null);
}

/** Read the local handoff for a version (browser fast path). */
export function readLocalHandoff(projectId, versionId, options) {
  return readDesignReviewHandoff(projectId, versionId, options);
}
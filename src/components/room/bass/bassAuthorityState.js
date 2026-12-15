import { PERSISTENCE_OUTCOME as OUTCOME } from "./persistenceOutcome.js";
/**
 * bassAuthorityState.js
 * ---------------------
 * THE one state vocabulary for the bass result band.
 *
 * A bass result can be in five honest states, and the UI must say which one it
 * is in rather than a single vague "Out of date":
 *
 *   PREVIEW ONLY              a previous result is retained while the design has
 *                             moved on — the values shown are a preview
 *   NEEDS CALCULATION         no result exists for the current design yet
 *   UPDATE REQUIRED           a previous result exists but design changes have
 *                             made those results outdated
 *   SAVING                    the completed result is saved and the engineering
 *                             publication is being written automatically
 *   PERFORMANCE CURRENT       the completed result is saved AND published
 *   SAVE FAILED               the result did not reach durable storage or the
 *                             publication refused it — reported together with
 *                             Retry save / Recalculate
 *
 * THERE IS NO MANUAL SAVE STEP. A completed authoritative bass result is saved
 * and published automatically (see useBassAuthorityAutoPublication), so the band
 * never asks the designer to save or publish anything: it reports SAVING while
 * that happens, PERFORMANCE CURRENT once it has, and SAVE FAILED — never a
 * pretended CURRENT — when it has not. ATOMIC: PERFORMANCE CURRENT is only
 * reached when the result is saved, current and published; a known failed
 * persistence for the result in hand always wins over a CURRENT claim.
 *
 * This module reads state only. It changes no score, threshold, fingerprint or
 * calculation: it compares the SAME completion/fingerprint conditions the bass
 * readiness authority already uses, and reports which label they imply.
 *
 * DOMAIN RULE — the bass band speaks only in the bass domain (P14, P18, P19,
 * P20). When a save is refused, only a bass-domain parameter may be named. A
 * gate outside that domain (P1–P13, P15–P17, P21) is a whole-design position,
 * never a bass problem: the completed bass assessment then stays current and
 * overall project readiness is shown only in Project Report.
 *
 * ASSUMED PARAMETERS — P15 (background noise floor) and P21 (early reflections)
 * are assumptions the designer states, not calculations the app owes. They are
 * terminal once the assumption exists, and they are never named as waiting,
 * missing, not calculated or outstanding anywhere.
 */

import { BASS_AUTHORITY_STATUS } from "./completedBassResultStore";

export const BASS_AUTHORITY_STATE = Object.freeze({
  CALCULATING: "calculating",
  PREVIEW_ONLY: "preview_only",
  NEEDS_CALCULATION: "needs_calculation",
  UPDATE_REQUIRED: "update_required",
  CALCULATED_NOT_PUBLISHED: "calculated_not_published",
  PUBLISHING: "publishing",
  CURRENT: "current",
  SAVE_FAILED: "save_failed",
  READ_UNAVAILABLE: "read_unavailable",
  // Bass results are saved and current, but the full engineering design is not
  // yet eligible for publication (e.g. no 5.1-equivalent loudspeaker system, or
  // a non-bass RP22 gate is outstanding). No publication work is active: the
  // engineering preflight correctly reports not_ready, so this is never
  // presented as an active save and never as Performance Current.
  BASS_CALCULATED: "bass_calculated",
});

/** The one copy for each state. Labels are rendered uppercase by the UI. */
export const BASS_AUTHORITY_COPY = Object.freeze({
  // ADI Stage E: the assessment is automatic. These states describe what ADI
  // is doing; none of them asks the designer to start a calculation.
  [BASS_AUTHORITY_STATE.CALCULATING]: {
    label: "Calculating bass performance",
    message: "ADI is calculating the achievable bass performance for your cinema. You can continue designing while this assessment completes.",
    actionLabel: null,
  },
  [BASS_AUTHORITY_STATE.PREVIEW_ONLY]: {
    label: "Updating bass performance",
    message: "Showing a preview. ADI will update the bass performance for the current design.",
    actionLabel: null,
  },
  [BASS_AUTHORITY_STATE.NEEDS_CALCULATION]: {
    label: "Bass performance pending",
    message: "ADI calculates the bass performance automatically once the room, speakers and seating are complete.",
    actionLabel: null,
  },
  [BASS_AUTHORITY_STATE.READ_UNAVAILABLE]: {
    label: "We couldn’t confirm these bass results.",
    message: null,
    quietVerification: true,
    actionLabel: null,
  },
  [BASS_AUTHORITY_STATE.UPDATE_REQUIRED]: {
    label: "Updating bass performance",
    message: "Your design has changed. ADI is updating the bass performance; the previous result is shown until it completes.",
    actionLabel: null,
  },
  // The completed result is saved and its publication is being written. This is
  // a transient state the designer watches, never a step they perform: there is
  // no action, because the save happens by itself.
  [BASS_AUTHORITY_STATE.CALCULATED_NOT_PUBLISHED]: {
    label: "Saving",
    message: "Calculated — saving so reports and proposals can use it.",
    actionLabel: null,
  },
  [BASS_AUTHORITY_STATE.PUBLISHING]: {
    label: "Publishing",
    message: "Calculated — publishing the current assessment.",
    actionLabel: null,
  },
  [BASS_AUTHORITY_STATE.CURRENT]: {
    label: "Performance Current",
    message: "Calculated and saved.",
    actionLabel: null,
  },
  // Bass is saved and current, but the full engineering design is not yet
  // eligible for publication. No save is in progress and no publication was
  // attempted. This is never shown as Saving or as Performance Current: it is
  // its own honest state, so an incomplete design is not presented as an
  // indefinitely active save.
  [BASS_AUTHORITY_STATE.BASS_CALCULATED]: {
    label: "Bass calculated",
    message: "Bass calculated. Complete the speaker layout and engineering assessment to enable reports.",
    actionLabel: null,
  },
});

/**
 * The one designer-facing status when the result did not become usable: one
 * label, one short explanation, and the two honest ways forward — save it again,
 * or recalculate it. It is never shown as an invitation to save by hand; the
 * save is automatic, so reaching this state means the automatic save did not
 * land and must not be presented as if it had.
 */
export const BASS_AUTHORITY_SAVE_FAILED_COPY = Object.freeze({
  label: "Bass result could not be saved",
  actionLabel: "Retry save",
  secondaryActionLabel: "Recalculate",
  message: "The bass result could not be saved, so reports and proposals cannot use it yet.",
});

/** Whether the durable write that failed belongs to the saved result in hand. */
function bassPersistenceFailed(durableWrite, resultFingerprint) {
  if (durableWrite?.writeSucceeded !== false) return false;
  const failedFingerprint = durableWrite?.writeFailedFingerprint || null;
  if (!failedFingerprint || !resultFingerprint) return true;
  return failedFingerprint === resultFingerprint;
}

/**
 * The bass domain: the ONLY parameters the bass panel may name as blockers.
 * P1–P13, P15–P17 and P21 sit outside it and are never named here.
 */
export const BASS_DOMAIN_PARAMETERS = Object.freeze([14, 18, 19, 20]);

/**
 * The assumed design parameters, by number. They are never waiting items.
 */
export const ASSUMED_PROJECT_PARAMETERS = Object.freeze([15, 21]);

/** Publication gates that are bass-domain facts, by the gate's own key. */
const BASS_DOMAIN_GATES = Object.freeze([
  "bass_current",
  "bass_identity",
  "bass_summary",
  "bass_authority",
  "p20_available",
]);

const BASS_PARAMETER_IN_REASON = /\bp(14|18|19|20)\b/i;

const failedGates = (attempt) => (
  Array.isArray(attempt?.gates) ? attempt.gates.filter((gate) => gate?.ok === false) : []
);

function firstBassParameter(text) {
  const match = String(text || "").match(BASS_PARAMETER_IN_REASON);
  return match ? Number(match[1]) : null;
}

/**
 * The reasons a save was refused, in the order the attempt recorded them.
 *
 * Internal field names (engineering_summary.p4, parameter_index.P4.level) stay
 * internal — they are read for a parameter NUMBER, never shown. A failing
 * bass-domain gate also contributes its label, so the gate's own parameter can
 * be named ("Current verified bass / P19", "P20 seat results available").
 */
function blockReasons(attempt = null) {
  return [
    ...(attempt?.missing || []).flatMap((item) => [item?.key, item?.label, item?.detail]),
    ...failedGates(attempt).flatMap((gate) => (
      BASS_DOMAIN_GATES.includes(gate?.key) ? [gate?.detail, gate?.label] : [gate?.detail]
    )),
    attempt?.message,
  ].filter((reason) => typeof reason === "string");
}

/**
 * The first BASS-DOMAIN parameter the attempt named, as the one short sentence
 * the bass panel may show, or null when no bass-domain parameter is at fault.
 */
export function bassDomainBlockNote(attempt = null) {
  for (const reason of blockReasons(attempt)) {
    const parameter = firstBassParameter(reason);
    if (parameter !== null) return `P${parameter} assessment needs updating.`;
  }
  return null;
}

/** Whether anything in the bass domain — a gate, or a named parameter — blocks. */
export function hasBassDomainBlocker(attempt = null) {
  return failedGates(attempt).some((gate) => BASS_DOMAIN_GATES.includes(gate?.key))
    || bassDomainBlockNote(attempt) !== null;
}

const ATTEMPT = Object.freeze({
  QUEUED: "queued",
  NOT_READY: "not_ready",
  FAILED: "failed",
  PUBLISHING: "publishing",
  ACKNOWLEDGED: "acknowledged",
});

/**
 * Resolve the state of the bass result band.
 *
 * @param {Object}  input
 * @param {Object}  input.completedBassAuthority — canonical completed bass store
 * @param {Object}  input.publicationAttempt     — the engineering publication attempt
 * @param {string}  input.lifecycleState         — shared bass lifecycle state
 * @param {boolean} input.calculationInProgress
 * @param {boolean} input.placementPreviewActive
 * @returns {{ code: string, label: string, message: string|null, actionLabel: string|null,
 *   attention?: boolean }}
 */
export function resolveBassAuthorityState({
  projectId = null,
  versionId = null,
  completedBassAuthority = null,
  publicationAttempt = null,
  engineeringFingerprint = null,
  publicationBassFingerprint = null,
  durable = null,
  durableWrite = null,
  lifecycleState = null,
  calculationInProgress = false,
  placementPreviewActive = false,
  // The engineering publication preflight verdict (publication.preflight.ready),
  // reused from the existing publication authority. When bass is saved and
  // current but preflight is not_ready, the design is not eligible for
  // publication: this is "Bass calculated", not an active save and not Current.
  // Undefined = unknown (no preflight wired); the resolver then falls back to
  // the existing CALCULATED_NOT_PUBLISHED (Saving) default for a pending save.
  preflightReady = undefined,
} = {}) {
  const withCopy = (code) => ({ code, ...BASS_AUTHORITY_COPY[code] });

  if (calculationInProgress === true) {
    // A result already exists for an earlier design: ADI is updating it, not
    // calculating it for the first time.
    const updating = !!completedBassAuthority?.contract?.job?.resultFingerprint;
    return {
      ...withCopy(BASS_AUTHORITY_STATE.CALCULATING),
      ...(updating ? { label: "Updating bass performance" } : {}),
    };
  }

  const status = completedBassAuthority?.authorityStatus || null;
  const contract = completedBassAuthority?.contract || null;
  const currentFingerprint = completedBassAuthority?.currentFingerprint || null;
  const resultFingerprint = contract?.job?.resultFingerprint || null;

  // The design has moved on from the saved result — a subwoofer move, a stale
  // authority, or an active placement preview. Whatever is on screen is then a
  // PREVIEW of the response, never the current authority, so this is decided
  // before any completed-result claim.
  const retryStoredRead = () => ({...withCopy(BASS_AUTHORITY_STATE.READ_UNAVAILABLE),
    actionLabel:'Try again',retryStoredRead:true,attention:true});
  if(durableWrite?.readStatus==='unavailable' && !durableWrite?.writePending && !durableWrite?.writeFailedFingerprint)
    return retryStoredRead();
  const designMovedOn = status === BASS_AUTHORITY_STATUS.UPDATING
    || status === BASS_AUTHORITY_STATUS.STALE
    || lifecycleState === "stale_needs_recalculation"
    || placementPreviewActive === true;
  if (contract && (placementPreviewActive || lifecycleState === "restoring")) return withCopy(BASS_AUTHORITY_STATE.PREVIEW_ONLY);
  if (designMovedOn) {
    // A previous result exists but the design has moved on: the results are
    // outdated, not absent. Distinguish this from the never-calculated case.
    return withCopy(!!resultFingerprint
      ? BASS_AUTHORITY_STATE.UPDATE_REQUIRED
      : BASS_AUTHORITY_STATE.NEEDS_CALCULATION);
  }

  // Saved AND current: the completed contract is the authority for the design
  // as it stands now. This is the same completion test the readiness authority
  // applies — the band never invents its own.
  const resultIsCurrent = status === BASS_AUTHORITY_STATUS.AUTHORITATIVE
    && !!currentFingerprint
    && !!resultFingerprint
    && currentFingerprint === resultFingerprint;

  if (resultIsCurrent) {
    // ATOMIC SAVE, first: a result whose persistence is known to have failed is
    // never called current, whatever any publication receipt says. The failed
    // write names the result it failed to store, so a failure for an older
    // result can never block a newer one.
    if (bassPersistenceFailed(durableWrite, currentFingerprint)) {
      return {
        code: BASS_AUTHORITY_STATE.SAVE_FAILED,
        ...BASS_AUTHORITY_SAVE_FAILED_COPY,
        attention: true,
      };
    }
    if (durableWrite?.writePending === true && durableWrite.writePendingFingerprint === currentFingerprint)
      return withCopy(BASS_AUTHORITY_STATE.CALCULATED_NOT_PUBLISHED);
    // Completion is not engineering publication. A receipt must name this
    // engineering assessment AND the same completed bass calculation.
    const identityMatches = !!engineeringFingerprint
      && publicationBassFingerprint === currentFingerprint;
    const matchingAttempt = identityMatches
      && publicationAttempt?.fingerprint === engineeringFingerprint ? publicationAttempt : null;
    const saved = durable?.publication;
    const durableMatches = identityMatches
      && !!projectId && !!versionId
      && durable?.version?.id === versionId
      && saved?.report_snapshot?.report_project?.project_id === projectId
      && saved?.report_snapshot?.report_project?.version_id === versionId
      && durable?.version?.published_fingerprint === engineeringFingerprint
      && saved?.engineering_fingerprint === engineeringFingerprint
      && saved?.provenance?.bass_fingerprint === currentFingerprint
      && durable?.acknowledgement?.durably_published === true;
    const attemptStatus = matchingAttempt?.status || null;
    // An older in-memory acknowledgement cannot overrule a later negative read.
    if (durable?.status==='stale' && ![ATTEMPT.QUEUED,ATTEMPT.PUBLISHING,ATTEMPT.FAILED].includes(attemptStatus)) {
      // An exact completed calculation can outlive a stale publication.
      // Re-solving it may reproduce the same key and never wake the publisher.
      // The explicit action still requires the complete existing preflight,
      // saved contract, geometry, live grant, revision and durable readback.
      const refresh = identityMatches && preflightReady === true && durable.readState === 'success' &&
        ['design_changed','selection_conflict'].includes(durable.evidenceState);
      return {...withCopy(BASS_AUTHORITY_STATE.READ_UNAVAILABLE),label:'Bass results need updating.',
        actionLabel:'Update results',...(refresh ? {retryPublicationOnly:true} : {retryAssessment:true}),attention:true};
    }
    if (durable?.readState!=='failed' && durableWrite?.readStatus!=='unavailable' &&
        (attemptStatus === ATTEMPT.ACKNOWLEDGED || durableMatches)) return withCopy(BASS_AUTHORITY_STATE.CURRENT);
    if (attemptStatus === ATTEMPT.PUBLISHING) {
      return withCopy(BASS_AUTHORITY_STATE.PUBLISHING);
    }
    const scopedWriteOutcome = durableWrite?.writeFailedFingerprint === currentFingerprint
      ? durableWrite.persistenceOutcome : null;
    if (scopedWriteOutcome === OUTCOME.ADMISSION_DENIED || scopedWriteOutcome === OUTCOME.OUTCOME_UNVERIFIED) {
      const blocked = scopedWriteOutcome === OUTCOME.ADMISSION_DENIED;
      return { ...withCopy(BASS_AUTHORITY_STATE.READ_UNAVAILABLE),
        quietVerification: false, label: blocked ? "Bass save blocked" : "Bass save outcome unverified",
        message: blocked ? "Verify editing control before retrying the bass save."
          : "The save outcome could not be verified. Retry to check storage before writing.",
        actionLabel: blocked ? "Retry save" : "Verify save", retryPersistence: true, attention: true };
    }
    if (scopedWriteOutcome === OUTCOME.VERIFICATION_UNAVAILABLE) {
      return retryStoredRead();
    }
    if (attemptStatus === ATTEMPT.FAILED) {
      if (matchingAttempt.failureKind === OUTCOME.VERIFICATION_UNAVAILABLE) {
        if (matchingAttempt.verificationStage === 'bass_mismatch' || matchingAttempt.verificationStage === 'bass_incomplete') {
          return { ...withCopy(BASS_AUTHORITY_STATE.READ_UNAVAILABLE),
            label: "Bass results need updating.",
            actionLabel: "Update results", retryAssessment: true, attention: true };
        }
        return { ...withCopy(BASS_AUTHORITY_STATE.READ_UNAVAILABLE),
          actionLabel: "Try again", retryPublicationOnly: true, attention: true };
      }
      const blocked = matchingAttempt.failureKind === OUTCOME.ADMISSION_DENIED;
      const confirmed = matchingAttempt.failureKind === OUTCOME.FAILED && matchingAttempt.publicationRequestSent;
      return { ...withCopy(BASS_AUTHORITY_STATE.BASS_CALCULATED),
        label: blocked ? "Engineering publication blocked"
          : confirmed ? "Engineering publication failed" : "Engineering publication unverified",
        message: blocked ? "Verify editing control before retrying publication."
          : confirmed ? "The engineering assessment could not be published."
            : "Engineering publication could not be verified.",
        actionLabel: "Retry publication", retryPublicationOnly: true, attention: true };
    }
    if (attemptStatus === ATTEMPT.NOT_READY) {
      if (failedGates(matchingAttempt).some(gate => gate.key === 'minimum_system')) {
        return { ...withCopy(BASS_AUTHORITY_STATE.BASS_CALCULATED),
          message: 'Select the front speakers, surrounds and at least one subwoofer to complete the engineering assessment.' };
      }
      if (hasCurrentUnassessedResponse(completedBassAuthority)) {
        return { ...withCopy(BASS_AUTHORITY_STATE.BASS_CALCULATED),
          label: "Bass target not reached",
          message: "The selected system falls short of the output target. P19 and P20 could not be assessed at that output." };
      }
      const bassNote = bassDomainBlockNote(matchingAttempt);
      return bassNote
        ? { ...withCopy(BASS_AUTHORITY_STATE.UPDATE_REQUIRED), message: bassNote }
        : withCopy(BASS_AUTHORITY_STATE.BASS_CALCULATED);
    }
    if (attemptStatus === ATTEMPT.QUEUED && durable?.readState === "failed") {
      return { ...withCopy(BASS_AUTHORITY_STATE.READ_UNAVAILABLE),
        label: "Checking bass results…", attention: false };
    }
    if (durable?.readState === "failed" || durableWrite?.readStatus === "unavailable") {
      return { ...withCopy(BASS_AUTHORITY_STATE.READ_UNAVAILABLE),
        actionLabel: "Try again", retryPublicationOnly: true, attention: true };
    }
    // CANCELLED, or no matching attempt yet: the publication has not
    // acknowledged the saved result. When the engineering preflight reports
    // not_ready, no save is active and the design is not eligible — this is
    // "Bass calculated", not Saving. When preflight is ready (or unknown), a
    // genuine save is pending and the band reports it as in progress.
    if (preflightReady === false) {
      return withCopy(BASS_AUTHORITY_STATE.BASS_CALCULATED);
    }
    return withCopy(BASS_AUTHORITY_STATE.CALCULATED_NOT_PUBLISHED);
  }

  if (durableWrite?.readStatus === "unavailable") return retryStoredRead();
  // A previous result is retained while the design has moved on: the values on
  // screen are a preview, not the current authority.
  return withCopy(BASS_AUTHORITY_STATE.NEEDS_CALCULATION);
}

// The selected system can finish its assessment with no gradeable response.
// A different layout, a stale result or a missing parameter cannot assert this.
export function hasCurrentUnassessedResponse(authority) {
  const p = authority?.contract?.productAnalysis?.parameters;
  return authority?.authorityStatus === BASS_AUTHORITY_STATUS.AUTHORITATIVE
    && !!authority.currentFingerprint && authority.currentFingerprint === authority.contract?.job?.resultFingerprint
    && p?.p14?.pass === false
    && [p.p19, p.p20].every(metric => metric?.status === "complete" && metric.notAssessable === true
      && metric.value === null && metric.reason === "p14-operating-point-not-achieved");
}

export default resolveBassAuthorityState;
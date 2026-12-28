import {
  BASS_ANALYSIS_CONTRACT_VERSION,
  COMPLETED_BASS_CACHE_VERSION,
  INSTANCE_AUTHORITY_VERSION,
  RP22_BASS_METRIC_SCHEMA_VERSION,
} from "@/lib/bassAuthorityVersion";
import {
  gradeP19,
  gradeP20,
} from "@/components/utils/rp22/bassGradingAuthority";
import {
  buildCanonicalBassResult,
  validateCanonicalBassResult,
} from "@/components/room/bass/canonicalBassResult";
import { buildCurveSignature } from "@/components/room/bass/bassResultAuthority";
import { cloneCorrectionTrace } from "@/components/room/bass/correctionTraceAuthority";
import { findSavedContractForFingerprint } from "@/components/room/bass/bassIdentityReconciliation";

export { COMPLETED_BASS_CACHE_VERSION };

/**
 * Explicit authority status — distinct from job status.
 *
 * `complete` (job status) means the analysis finished; it does NOT mean the
 * metrics are authoritative. Use `authorityStatus` to gate publication,
 * exports, and UI authority indicators.
 */
export const BASS_AUTHORITY_STATUS = Object.freeze({
  LOADING: "LOADING",
  UPDATING: "UPDATING",
  STALE: "STALE",
  BLOCKED: "BLOCKED",
  ERROR: "ERROR",
  UNCALCULATED: "UNCALCULATED",
  NOT_VERIFIED: "NOT_VERIFIED",
  AUTHORITATIVE: "AUTHORITATIVE",
  LIMITED: "LIMITED",
});

export function isStructurallyCompleteBassContract(contract) {
  const status = contract?.job?.status;
  return ["ready", "complete"].includes(status)
    && contract?.version === BASS_ANALYSIS_CONTRACT_VERSION
    && contract?.metricSchemaVersion === RP22_BASS_METRIC_SCHEMA_VERSION
    && contract?.job?.metricSchemaVersion === RP22_BASS_METRIC_SCHEMA_VERSION
    && !!contract?.selectedCandidate
    && !!contract?.selectedCandidateId
    && !!contract?.job?.resultFingerprint
    && !!contract?.job?.currentJobFingerprint
    && contract.job.resultFingerprint === contract.job.currentJobFingerprint;
}

/**
 * Authoritative: structurally complete AND metric publication is valid.
 *
 * A contract that is structurally complete but has an invalid or missing
 * metricPublication receipt is NOT authoritative — its metrics must not be
 * published downstream.
 */
export function hasCanonicalSeatMetricAuthority(contract) {
  const realSeatCount = Number(contract?.provenance?.realSeatCount);
  if (!Number.isInteger(realSeatCount) || realSeatCount < 0) return false;
  // Not-assessable P19/P20 is a terminal state with legitimately empty per-seat
  // results. Skip the per-seat count check when the parameter declares
  // notAssessable — the contract carries the failure reason instead.
  // P19 is RSP-only — no per-seat P19 results to validate.
  const p19Param = contract?.productAnalysis?.parameters?.p19;
  const p19NotAssessable = p19Param?.notAssessable === true;
  const p20Param = contract?.productAnalysis?.parameters?.p20;
  const p20NotAssessable = p20Param?.notAssessable === true;
  const p20Seats = contract?.selectedCandidate?.perSeatP20Results;
  if (!p20NotAssessable && p20Param?.status === "complete" && (!Array.isArray(p20Seats)
    || p20Seats.length !== realSeatCount
    || p20Seats.some((seat) => !seat?.seatId || !Number.isFinite(seat?.variationDbRaw) || !Number.isFinite(seat?.level)))) return false;
  return true;
}

export function isAuthoritativeBassContract(contract) {
  if (!isStructurallyCompleteBassContract(contract)) return false;
  if (!hasCanonicalSeatMetricAuthority(contract)) return false;
  const envelopeValidation = validateAssessmentEnvelopeAuthority(contract);
  if (!envelopeValidation.valid) return false;
  // Full worker contracts are projected during compaction. Every compact,
  // persisted or hydrated contract must carry and validate one BassResult.
  if (!contract?.finalOptimisedBassResponse) {
    const bassResultValidation = validateCanonicalBassResult(contract);
    if (!bassResultValidation.valid) return false;
  }
  const pub = contract?.metricPublication;
  return !!pub && pub.canonicalMetricPublicationValid === true;
}

/**
 * Exportable: authoritative (currently equivalent, but kept as a distinct
 * predicate so export gating can diverge from authority in future without
 * touching call sites).
 */
export function isExportableBassContract(contract) {
  return isAuthoritativeBassContract(contract);
}

// Backward-compat alias — explicit meaning: structural completeness only.
// Existing callers that only need the structural check are unaffected.
export const isCompletedBassContract = isStructurallyCompleteBassContract;

function cloneCurve(curve) {
  return Array.isArray(curve) ? curve.map((point) => ({ ...point })) : [];
}

// ---------------------------------------------------------------------------
// Assessment envelope authority (v9)
//
// The compact contract carries ONE authoritative assessment/marker envelope
// so the finished graph adapter can reconstruct P18/P19/P20 graph markers
// after cold reopen without re-running the bass engine.
//
// Grade validation: stored P19/P20 per-seat levels are validated against the
// CURRENT shared grading authority (inlined here for bare-Node compatibility).
// If a persisted level disagrees with the current mapper, the contract is
// rejected as NOT_VERIFIED — it is never cosmetically repaired in the UI.
//
// Band validation: P19/P20 worst frequencies must fall within
// [assessmentStartHz, assessmentEndHz]. An old fixed-20-Hz marker cannot
// become authoritative when the achieved P18 crossing is higher.
// ---------------------------------------------------------------------------

// Backward-compatible export names. The grading policy itself lives only in
// bassGradingAuthority.js so persistence cannot diverge from the live app.
export const gradeP19FromRaw = gradeP19;
export const gradeP20FromRaw = gradeP20;

/**
 * Build the authoritative assessment/marker envelope from a full contract's
 * finalOptimisedBassResponse. This is the ONE envelope persisted on the
 * compact contract and consumed by the finished graph adapter.
 */
export function buildAssessmentEnvelope(contract) {
  const finalResponse = contract?.finalOptimisedBassResponse;
  if (!finalResponse) return null;

  const achievedP18FrequencyHz = finalResponse.achievedP18FrequencyHz != null && Number.isFinite(Number(finalResponse.achievedP18FrequencyHz))
    ? Number(finalResponse.achievedP18FrequencyHz)
    : (finalResponse.finalSeatVariationData?.p18?.extensionHz != null && Number.isFinite(Number(finalResponse.finalSeatVariationData?.p18?.extensionHz))
      ? Number(finalResponse.finalSeatVariationData.p18.extensionHz)
      : null);

  const achievedP18Bounded = finalResponse.finalSeatVariationData?.p18?.achievedExtensionBounded === true
    || finalResponse.finalSeatVariationData?.p18?.authority?.achievedExtensionBounded === true;

  const assessmentStartHz = Number.isFinite(Number(finalResponse.assessmentStartHz))
    ? Number(finalResponse.assessmentStartHz)
    : null;

  const assessmentEndHz = Number.isFinite(Number(finalResponse.assessmentEndHz))
    ? Number(finalResponse.assessmentEndHz)
    : null;

  const officialP19WorstFrequencyHz = Number.isFinite(Number(finalResponse.finalSeatVariationData?.p19?.worstFrequencyHz))
    ? Number(finalResponse.finalSeatVariationData.p19.worstFrequencyHz)
    : null;

  // P20 worst seat: resolve from finalSeatVariationData or selectedCandidate
  const p20SeatData = finalResponse.finalSeatVariationData?.p20;
  const p20WorstSeatId = p20SeatData?.worstSeatId ?? contract?.selectedCandidate?.worstP20SeatId ?? null;
  const p20PerSeat = Array.isArray(p20SeatData?.perSeatResults) ? p20SeatData.perSeatResults : [];
  const worstP20 = p20PerSeat.find((s) => String(s?.seatId) === String(p20WorstSeatId))
    || p20PerSeat.reduce((worst, seat) => {
      if (!Number.isFinite(Number(seat?.variationDbRaw))) return worst;
      if (!worst || Math.abs(Number(seat.variationDbRaw)) > Math.abs(Number(worst.variationDbRaw))) return seat;
      return worst;
    }, null);
  const p20WorstFrequencyHz = worstP20 && Number.isFinite(Number(worstP20.worstFrequencyHz))
    ? Number(worstP20.worstFrequencyHz)
    : null;

  const p19TargetIdentity = finalResponse.p19TargetIdentity || "house-curve-target";

  return {
    achievedP18FrequencyHz,
    achievedP18Bounded,
    assessmentStartHz,
    assessmentEndHz,
    officialP19WorstFrequencyHz,
    p20WorstSeatId,
    p20WorstFrequencyHz,
    p19TargetIdentity,
  };
}

/**
 * Validate a contract's assessment envelope authority.
 *
 * For compact contracts: requires the stored assessmentEnvelope.
 * For full contracts: builds the envelope from finalOptimisedBassResponse.
 *
 * Validates:
 *   1. Envelope presence (v9 requirement — removing it causes rejection)
 *   2. Per-seat P19/P20 grades match the current shared mapper
 *   3. P19/P20 worst frequencies fall within [assessmentStartHz, assessmentEndHz]
 */
export function validateAssessmentEnvelopeAuthority(contract) {
  const isCompact = !contract?.finalOptimisedBassResponse;
  const envelope = isCompact
    ? contract?.assessmentEnvelope
    : buildAssessmentEnvelope(contract);

  if (!envelope) return { valid: false, reason: "missing-assessment-envelope" };

  // Not-assessable terminal state: when P19/P20 is declared not assessable
  // (e.g. P18 extension not achieved or assessment band invalid), the
  // assessment band limits are legitimately null. Skip the band limit, P18
  // authority parity, and per-seat grade checks — the contract carries the
  // failure reason instead. Still require the reference EQ and calibrated RSP
  // curves for graph rendering.
  const p19Param = contract?.productAnalysis?.parameters?.p19;
  const p20Param = contract?.productAnalysis?.parameters?.p20;
  const p19NotAssessable = p19Param?.notAssessable === true;
  const p20NotAssessable = p20Param?.notAssessable === true;
  const hasNotAssessable = p19NotAssessable || p20NotAssessable;

  // Stored Reference EQ must be byte-for-byte equivalent under the canonical
  // curve signature to the stored calibrated RSP response.
  const referenceEq = isCompact
    ? contract?.graphPayload?.referenceEq
    : contract?.finalOptimisedBassResponse?.referenceEq;
  const calibratedRsp = isCompact
    ? contract?.graphPayload?.postEqRspCurve
    : contract?.finalOptimisedBassResponse?.postEqRspCurve;
  if (!Array.isArray(referenceEq) || !referenceEq.length)
    return { valid: false, reason: "missing-reference-eq" };
  if (!Array.isArray(calibratedRsp) || !calibratedRsp.length)
    return { valid: false, reason: "missing-calibrated-rsp-response" };
  if (buildCurveSignature(referenceEq) !== buildCurveSignature(calibratedRsp))
    return { valid: false, reason: "reference-eq-calibrated-rsp-mismatch" };

  if (hasNotAssessable) {
    // A legacy null crossing could be coerced to 0 Hz and graded Level 4.
    // Require a fresh result instead of restoring that impossible grade.
    const p18 = contract?.productAnalysis?.parameters?.p18;
    if (p18?.value === null && p18.level > 0 && p18.designHz === 0)
      return { valid: false, reason: "p18-grade-without-extension" };
    // Terminal not-assessable state — skip band limit, P18 parity, and
    // per-seat grade validation. But still verify the not-assessable
    // declaration is well-formed: a non-empty reason, level 0, and null
    // value. A contract with notAssessable:true but no reason or a non-zero
    // level is not a legitimate terminal state — reject it.
    if (p19NotAssessable) {
      const reason = p19Param?.notAssessableReason || p19Param?.reason;
      if (typeof reason !== "string" || !reason.trim())
        return { valid: false, reason: "p19-not-assessable-missing-reason" };
      if (Number(p19Param?.level) !== 0)
        return { valid: false, reason: `p19-not-assessable-invalid-level:${p19Param?.level}` };
      if (p19Param?.value != null)
        return { valid: false, reason: "p19-not-assessable-non-null-value" };
    }
    if (p20NotAssessable) {
      const reason = p20Param?.notAssessableReason || p20Param?.reason;
      if (typeof reason !== "string" || !reason.trim())
        return { valid: false, reason: "p20-not-assessable-missing-reason" };
      if (Number(p20Param?.level) !== 0)
        return { valid: false, reason: `p20-not-assessable-invalid-level:${p20Param?.level}` };
      if (p20Param?.value != null)
        return { valid: false, reason: "p20-not-assessable-non-null-value" };
    }
    return { valid: true, reason: null };
  }

  if (!Number.isFinite(Number(envelope.achievedP18FrequencyHz)))
    return { valid: false, reason: "missing-achieved-p18-frequency" };
  if (!Number.isFinite(Number(envelope.assessmentStartHz)))
    return { valid: false, reason: "missing-assessment-start-hz" };
  if (!Number.isFinite(Number(envelope.assessmentEndHz)))
    return { valid: false, reason: "missing-assessment-end-hz" };

  if (envelope.p19TargetIdentity !== "house-curve-target")
    return { valid: false, reason: `p19-target-identity-missing-or-invalid:${String(envelope.p19TargetIdentity)}` };

  // Four-way P18 authority parity: the selected candidate, envelope, assessment
  // start, and product-analysis card must all carry the same canonical achieved
  // P18 crossing. A transition-window contract with a stale fixed-20-Hz
  // assessmentStartHz alongside a higher achieved P18 crossing is rejected
  // here — it must be replaced by a fresh canonical calculation. All four
  // values are required; missing any one is a rejection (no partial authority
  // by filtering). Full-precision values are compared (no rounding/display).
  const P18_AUTHORITY_TOLERANCE_HZ = 0.01;
  const candidateP18Raw = contract?.selectedCandidate?.achievedP18FrequencyHz;
  const envelopeP18Raw = envelope.achievedP18FrequencyHz;
  const envelopeStartRaw = envelope.assessmentStartHz;
  const cardP18Raw = contract?.productAnalysis?.parameters?.p18?.value;
  if (candidateP18Raw == null || envelopeP18Raw == null
    || envelopeStartRaw == null || cardP18Raw == null) {
    return { valid: false, reason: `p18-authority-missing:${candidateP18Raw ?? null}:${envelopeP18Raw ?? null}:${envelopeStartRaw ?? null}:${cardP18Raw ?? null}` };
  }
  const candidateP18 = Number(candidateP18Raw);
  const envelopeP18 = Number(envelopeP18Raw);
  const envelopeStartHz = Number(envelopeStartRaw);
  const cardP18 = Number(cardP18Raw);
  if (!Number.isFinite(candidateP18) || !Number.isFinite(envelopeP18)
    || !Number.isFinite(envelopeStartHz) || !Number.isFinite(cardP18)) {
    return { valid: false, reason: `p18-authority-missing:${candidateP18}:${envelopeP18}:${envelopeStartHz}:${cardP18}` };
  }
  const p18Spread = Math.max(candidateP18, envelopeP18, envelopeStartHz, cardP18)
    - Math.min(candidateP18, envelopeP18, envelopeStartHz, cardP18);
  if (p18Spread > P18_AUTHORITY_TOLERANCE_HZ) {
    return { valid: false, reason: `p18-authority-split:${candidateP18}:${envelopeP18}:${envelopeStartHz}:${cardP18}` };
  }

  // P19 is RSP-only — no per-seat P19 grades to validate.

  // Validate per-seat P20 grades against current shared mapper
  const p20Seats = contract?.selectedCandidate?.perSeatP20Results;
  if (Array.isArray(p20Seats)) {
    for (const seat of p20Seats) {
      if (!Number.isFinite(Number(seat?.variationDbRaw))) continue;
      const expectedLevel = gradeP20FromRaw(seat.variationDbRaw);
      const storedLevel = Number(seat?.level);
      if (expectedLevel != null && Number.isFinite(storedLevel) && expectedLevel !== storedLevel) {
        return { valid: false, reason: `p20-grade-mismatch:seat:${seat.seatId}:stored:${storedLevel}:expected:${expectedLevel}` };
      }
    }
  }

  // Band validation: worst frequencies must be within [assessmentStartHz, assessmentEndHz]
  const start = Number(envelope.assessmentStartHz);
  const end = Number(envelope.assessmentEndHz);
  if (Number.isFinite(Number(envelope.officialP19WorstFrequencyHz))) {
    const f = Number(envelope.officialP19WorstFrequencyHz);
    if (f < start || f > end)
      return { valid: false, reason: `p19-worst-frequency-out-of-band:${f}:${start}:${end}` };
  }
  if (Number.isFinite(Number(envelope.p20WorstFrequencyHz))) {
    const f = Number(envelope.p20WorstFrequencyHz);
    if (f < start || f > end)
      return { valid: false, reason: `p20-worst-frequency-out-of-band:${f}:${start}:${end}` };
  }

  return { valid: true, reason: null };
}

/**
 * Build the minimum finished-result graph payload from a full contract.
 *
 * Only the curves and scalars genuinely consumed by buildBassGraphSeries are
 * preserved. Room-engine curves (rspRawCurve, normalizedSeries, per-seat raw)
 * are NOT persisted — they are already available from the live room engine
 * after hydration and are identical when the fingerprint matches.
 *
 * Signatures (postEqCurveSignature, filterBankSignature) are NOT persisted —
 * they are recomputed from the saved curves using the SAME canonical helpers
 * during adapter construction (finishedGraphAdapter.js).
 */
function buildGraphPayload(contract) {
  const finalResponse = contract?.finalOptimisedBassResponse;
  if (!finalResponse?.postEqRspCurve?.length) return null;
  const candidate = contract?.selectedCandidate;
  return {
    postEqRspCurve: cloneCurve(finalResponse.postEqRspCurve),
    // Canonical correction curve is a distinct engineering authority from the
    // final post-EQ response. Persist it verbatim so cold hydration can satisfy
    // the same finalOptimisedBassAuthorityMatches gate as a live calculation.
    correctionCurve: cloneCurve(finalResponse.correctionCurve),
    // The REAL pre-smoothing correction envelope, persisted so a cached reopen
    // can still prove (per frequency) whether smoothing limited the correction.
    // Absent for results persisted before it was carried through.
    rawCorrectionCurve: cloneCurve(finalResponse.rawCorrectionCurve),
    referenceEq: cloneCurve(finalResponse.referenceEq),
    productionHouseCurveTarget: cloneCurve(finalResponse.canonicalTargetCurve),
    maximumSplCurveAfterEq: cloneCurve(finalResponse.maximumSplCurveAfterEq),
    postEqPerSeatCurves: (Array.isArray(finalResponse.postEqPerSeatCurves) ? finalResponse.postEqPerSeatCurves : [])
      .map((seat) => ({ seatId: seat.seatId, responseData: cloneCurve(seat.responseData) }))
      .filter((seat) => seat.seatId && seat.responseData.length),
    eqFilterBank: (Array.isArray(finalResponse.eqFilterBank) ? finalResponse.eqFilterBank : [])
      .map((filter) => ({ ...filter })),
    sourceCapabilityCurves: (Array.isArray(finalResponse.sourceCapabilityCurves) ? finalResponse.sourceCapabilityCurves : [])
      .map((curve) => cloneCurve(curve))
      .filter((curve) => Array.isArray(curve) && curve.length >= 2),
    selectedCandidateId: finalResponse.selectedCandidateId || contract.selectedCandidateId || null,
    operatingLevelOffsetDb: Number.isFinite(finalResponse.operatingLevelOffsetDb) ? finalResponse.operatingLevelOffsetDb : 0,
    maximumSplSafetyMarginDb: Number.isFinite(finalResponse.maximumSplSafetyMarginDb) ? finalResponse.maximumSplSafetyMarginDb : 0,
    correctionStartHz: Number.isFinite(finalResponse.correctionStartHz) ? finalResponse.correctionStartHz : null,
    correctionEndHz: Number.isFinite(finalResponse.correctionEndHz) ? finalResponse.correctionEndHz : null,
    // Correction trace persisted verbatim so a cached reopen explains the same
    // correction shortfall as the live calculation, without needing the raw
    // curves. Null for results persisted before the trace existed.
    correctionTrace: cloneCorrectionTrace(finalResponse.correctionTrace),
    designEqFitProfile: candidate?.designEqFitProfile || null,
    // Canonical unsmoothed flat-reference Room Response — carried through
    // compaction so the finished graph restores on cold reopen.
    roomResponseCurve: cloneCurve(finalResponse.roomResponseCurve),
    // Product-aware physical RSP response BEFORE EQ — the genuine modelled room
    // response (modal peaks and nulls), carried through compaction so the Expert
    // Curve View's Raw / before EQ layer survives a cached reopen. This is the
    // SAME field and the SAME curve the live graph already renders; it is never
    // derived from another curve. Absent on snapshots written before it was
    // carried through — the adapter then leaves the layer unavailable rather than
    // substituting the normalized Room / layout response.
    physicalRawResponseCurve: cloneCurve(finalResponse.physicalRawResponseCurve),
    // Raw per-seat room response curves (before EQ). Persisted so the graph
    // can show raw → EQ → target for any selected seat after cached reopen.
    perSeatRoomResponseCurves: (Array.isArray(finalResponse.perSeatRawCurves) ? finalResponse.perSeatRawCurves : [])
      .map((seat) => ({ seatId: seat.seatId, responseData: cloneCurve(seat.responseData) }))
      .filter((seat) => seat.seatId && seat.responseData.length),
  };
}

export function compactCompletedBassContract(contract, { graphPayloadTimings = null } = {}) {
  if (!isCompletedBassContract(contract)) return null;
  const graphStartedAt = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
  const graphPayload = buildGraphPayload(contract);
  if (graphPayloadTimings) {
    graphPayloadTimings.graphPayload = (((typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now()) - graphStartedAt);
  }
  const bassResult = buildCanonicalBassResult(contract, graphPayload);
  return {
    version: contract.version,
    instanceAuthorityVersion: INSTANCE_AUTHORITY_VERSION,
    metricSchemaVersion: RP22_BASS_METRIC_SCHEMA_VERSION,
    analysisId: contract.analysisId,
    fingerprints: contract.fingerprints,
    job: { ...contract.job, status: "complete" },
    productAnalysis: { status: "complete", parameters: contract.productAnalysis?.parameters || {} },
    responseBasis: contract.selectedCandidate?.responseBasis || contract.responseBasis || null,
    selectedMode: contract.selectedMode,
    selectedCandidateId: contract.selectedCandidateId,
    selectedCandidate: {
      id: contract.selectedCandidate?.id || contract.selectedCandidateId,
      worstP20SeatId: contract.selectedCandidate?.worstP20SeatId || null,
      perSeatP19Results: [], // P19 is RSP-only — no per-seat P19 results.
      perSeatP20Results: contract.selectedCandidate?.perSeatP20Results || [],
      p14TargetBasis: contract.selectedCandidate?.p14TargetBasis || contract.productAnalysis?.parameters?.p14?.targetBasis || "minimum",
      achievedP18FrequencyHz: contract.selectedCandidate?.achievedP18FrequencyHz != null && Number.isFinite(Number(contract.selectedCandidate?.achievedP18FrequencyHz))
        ? Number(contract.selectedCandidate.achievedP18FrequencyHz)
        : (contract.finalOptimisedBassResponse?.achievedP18FrequencyHz != null && Number.isFinite(Number(contract.finalOptimisedBassResponse?.achievedP18FrequencyHz))
          ? Number(contract.finalOptimisedBassResponse.achievedP18FrequencyHz)
          : null),
    },
    requestedP14TargetDb: Number.isFinite(contract.selectedP14TargetDb) ? contract.selectedP14TargetDb : null,
    requestedP14Basis: contract.selectedP14TargetBasis || null,
    requestedP14Level: Number.isFinite(contract.selectedP14Level) ? contract.selectedP14Level : null,
    requestedP18ExtensionHz: Number.isFinite(contract.selectedP18RequiredExtensionHz) ? contract.selectedP18RequiredExtensionHz : null,
    assessmentEnvelope: buildAssessmentEnvelope(contract),
    metricPublication: contract.metricPublication || null,
    // Keep the tiny exact source evidence with the same verified fingerprint.
    // Never derive alignment from the saved raw DSP controls on reopen.
    roomResponse: contract.roomResponse?.sourceLayout ? {sourceLayout:contract.roomResponse.sourceLayout} : undefined,
    provenance: contract.provenance || {},
    graphPayload,
    bassResult,
  };
}

/**
 * Validate that a completed bass contract's stored P14 identity matches the
 * currently requested P14 identity. Defense-in-depth: the calibration fingerprint
 * already includes P14 identity (v4+), so a fingerprint mismatch rejects wrong
 * results at the cache layer. This function provides an explicit second check
 * at the contract level so a ready result is never presented under mismatched
 * P14 identity.
 */
export function bassContractMatchesRequestedP14(contract, requested) {
  if (!contract) return false;
  // Handle both full contracts (selectedP14*) and compact contracts (requestedP14*).
  // Compact contracts store requestedP14TargetDb/requestedP14Basis/requestedP14Level
  // instead of selectedP14*, so read both field names.
  const cDb = Number.isFinite(contract.selectedP14TargetDb) ? contract.selectedP14TargetDb
    : (Number.isFinite(contract.requestedP14TargetDb) ? contract.requestedP14TargetDb : null);
  const cBasis = contract.selectedP14TargetBasis || contract.requestedP14Basis || null;
  const cLevel = Number.isFinite(contract.selectedP14Level) ? contract.selectedP14Level
    : (Number.isFinite(contract.requestedP14Level) ? contract.requestedP14Level : null);
  const cExtHz = Number.isFinite(contract.selectedP14RequiredExtensionHz) ? contract.selectedP14RequiredExtensionHz : null;
  const rDb = Number.isFinite(requested?.selectedP14TargetDb) ? requested.selectedP14TargetDb : null;
  const rBasis = requested?.p14TargetBasis || requested?.selectedP14TargetBasis || null;
  const rLevel = Number.isFinite(requested?.requestedLevel) ? requested.requestedLevel : (Number.isFinite(requested?.selectedP14Level) ? requested.selectedP14Level : null);
  const rExtHz = Number.isFinite(requested?.selectedP14RequiredExtensionHz) ? requested.selectedP14RequiredExtensionHz : null;
  // Extension Hz is derived from basis+level; compact contracts don't store it
  // explicitly. Only compare when both sides have a finite value.
  if (cExtHz !== null && rExtHz !== null && cExtHz !== rExtHz) return false;
  return cDb === rDb && cBasis === rBasis && cLevel === rLevel;
}

/** Preserve already-calculated supplemental curves during same-result cache promotion.
 * No cross-fingerprint borrowing, recalculation, or replacement of populated evidence.
 */
export function retainCompletedBassGraphEvidence(contract, previous) {
  const fp = contract?.job?.resultFingerprint;
  const nextGraph = contract?.graphPayload;
  const oldGraph = previous?.graphPayload;
  if (!fp || previous?.job?.resultFingerprint !== fp || !nextGraph || !oldGraph
    || !nextGraph.postEqRspCurve?.length || !oldGraph.postEqRspCurve?.length
    || buildCurveSignature(nextGraph.postEqRspCurve) !== buildCurveSignature(oldGraph.postEqRspCurve)) return contract;
  let graph = nextGraph;
  for (const key of ['roomResponseCurve', 'perSeatRoomResponseCurves']) {
    if (!nextGraph[key]?.length && oldGraph[key]?.length) graph = { ...graph, [key]: oldGraph[key] };
  }
  return graph === nextGraph ? contract : { ...contract, graphPayload: graph };
}

export function buildPersistedBassAuthority(existing, currentFingerprint, contract = null, forceUpdating = false) {
  const compatibleExisting = existing
    && existing.version === COMPLETED_BASS_CACHE_VERSION
    && existing.instanceAuthorityVersion === INSTANCE_AUTHORITY_VERSION
    && existing.metricSchemaVersion === RP22_BASS_METRIC_SCHEMA_VERSION;
  const previous = compatibleExisting ? existing : {};
  const completedByFingerprint = { ...(previous.completedByFingerprint || {}) };
  // If the contract is already compact (has graphPayload, lacks
  // finalOptimisedBassResponse), use it directly instead of re-compacting.
  // Re-compacting a compact contract would lose the graphPayload because
  // buildGraphPayload reads from finalOptimisedBassResponse which is absent.
  const isAlreadyCompact = contract && !contract.finalOptimisedBassResponse && contract.graphPayload;
  let compact = isAlreadyCompact ? contract : compactCompletedBassContract(contract);
  if (compact) {
    // Preserve the recommendation field from the existing snapshot.
    // publishRecommendation attaches the Recommendation Engine output to the
    // snapshot AFTER the bass result is published. Without this preservation,
    // a subsequent cache sync would overwrite the snapshot with a fresh compact
    // contract (which has no recommendation) and lose the recommendation —
    // causing ADI to fall to "No further engineering changes" on refresh.
    const existingSnapshot = completedByFingerprint[compact.job.resultFingerprint];
    compact = retainCompletedBassGraphEvidence(compact, existingSnapshot);
    if (existingSnapshot?.recommendation) {
      completedByFingerprint[compact.job.resultFingerprint] = {
        ...compact,
        recommendation: existingSnapshot.recommendation,
      };
    } else {
      completedByFingerprint[compact.job.resultFingerprint] = compact;
    }
  }
  // The snapshot map stays bounded, but the CURRENT fingerprint's contract is
  // never evicted by the cap. The P14 target bank in the same cache record still
  // holds every verified contract, and a restore must be able to reconcile the
  // row back to CURRENT — a cap that hides the matching contract made a valid
  // saved result permanently invisible.
  const MAX_COMPLETED_SNAPSHOTS = 8;
  const fingerprint = currentFingerprint || compact?.job?.resultFingerprint || previous.currentFingerprint || null;
  const orderedKeys = Object.keys(completedByFingerprint)
    .sort((left, right) => Number(completedByFingerprint[right]?.job?.completedAtMs || 0) - Number(completedByFingerprint[left]?.job?.completedAtMs || 0));
  // The completed-contract map is bounded by TOTAL serialised size, not just
  // entry count. The currently selected authoritative contract (the current
  // fingerprint) is ALWAYS retained — it is the P19/P20 authority every report
  // and the readiness gate read — even when its size alone exceeds the
  // configured budget. Dropping it would silently truncate engineering
  // evidence; when it alone exceeds the platform's write limit the write queue
  // fails explicitly with HTTP 429, which is reported as an unsaved assessment.
  // Every OTHER contract must fit within the remaining budget. The
  // first-two exemption that let two ~1 MB contracts combine into a ~2 MB
  // write — above the platform limit — is removed. The P14 target bank
  // remains a separate persistence path for contracts evicted here.
  const MAX_COMPLETED_CACHE_BYTES = 1250000;
  const priorityKeys = [fingerprint, ...orderedKeys].filter((key, index, keys) => key && completedByFingerprint[key] && keys.indexOf(key) === index);
  const keptKeys = [];
  let retainedBytes = 0;
  for (const key of priorityKeys) {
    const bytes = JSON.stringify(completedByFingerprint[key]).length;
    if (keptKeys.length >= MAX_COMPLETED_SNAPSHOTS) break;
    // The current authoritative contract is always retained regardless of
    // budget — never silently truncated. An oversized current contract
    // produces an explicit write failure (HTTP 429) instead.
    if (key === fingerprint) {
      keptKeys.push(key);
      retainedBytes += bytes;
      continue;
    }
    // Every other contract must fit within the remaining budget.
    if (retainedBytes + bytes > MAX_COMPLETED_CACHE_BYTES) continue;
    keptKeys.push(key);
    retainedBytes += bytes;
  }
  const bounded = Object.fromEntries(keptKeys.map((key) => [key, completedByFingerprint[key]]));
  const matching = fingerprint ? bounded[fingerprint] || null : null;
  return {
    version: COMPLETED_BASS_CACHE_VERSION,
    instanceAuthorityVersion: INSTANCE_AUTHORITY_VERSION,
    metricSchemaVersion: RP22_BASS_METRIC_SCHEMA_VERSION,
    currentFingerprint: fingerprint,
    // Preserve "complete" when a matching structurally-complete snapshot exists
    // for the current fingerprint, even if forceUpdating is true (transient
    // incomplete contract from a worker that hasn't produced a replacement yet).
    // Only downgrade to "updating" when no matching snapshot exists.
    status: matching ? "complete" : fingerprint ? "updating" : "uncalculated",
    completedByFingerprint: bounded,
    updatedAtMs: Date.now(),
  };
}

/**
 * Reconstruct the persisted-authority wrapper from a raw ProjectAnalysisCache
 * record. This is the exact adapter used by hydrateCompletedBassAuthority().
 *
 * Copies the record's persisted cache, instance, and RP22 metric generations.
 * It must never stamp current versions onto an old record, because doing so
 * would relabel stale physics as current authority.
 */
export function buildHydratedPersistedWrapper(record) {
  if (!record) return null;
  const completed = { ...(record.completed_by_fingerprint || {}) };
  for (const publication of Object.values(record.engineering_publications || {})) {
    const evidence = publication?.bass_evidence;
    const fp = publication?.provenance?.bass_fingerprint;
    if (fp && evidence?.fingerprint === fp && completed[fp]) completed[fp] = retainCompletedBassGraphEvidence(
      completed[fp], { job: { resultFingerprint: fp }, graphPayload: evidence.graphPayload });
  }
  return {
    version: record.completed_cache_version,
    instanceAuthorityVersion: record.instance_authority_version,
    metricSchemaVersion: record.metric_schema_version,
    currentFingerprint: record.current_fingerprint,
    status: record.status,
    completedByFingerprint: completed,
  };
}

/**
 * Resolve the persisted bass authority for a project.
 *
 * Cache isolation: records without the correct instanceAuthorityVersion are
 * treated as stale and rejected. Old CFG-keyed results always miss.
 */
export function resolvePersistedBassAuthority(projectId, persisted, { bankTargets = null } = {}) {
  const state = persisted && typeof persisted === "object" ? persisted : {};

  // Cache isolation: reject records without the current cache, instance, and metric generations.
  if (state.version !== COMPLETED_BASS_CACHE_VERSION
    || state.instanceAuthorityVersion !== INSTANCE_AUTHORITY_VERSION
    || state.metricSchemaVersion !== RP22_BASS_METRIC_SCHEMA_VERSION) {
    return {
      projectId: String(projectId || "free"),
      status: "uncalculated",
      authorityStatus: BASS_AUTHORITY_STATUS.UNCALCULATED,
      currentFingerprint: null,
      contract: null,
      structurallyComplete: false,
      authoritative: false,
      exportable: false,
      publicationRejectionReason: null,
    };
  }

  const currentFingerprint = state.currentFingerprint || null;
  const snapshots = state.completedByFingerprint || {};

  // Also reject individual snapshots that lack the authority version.
  const validSnapshots = Object.fromEntries(
    Object.entries(snapshots).filter(
      ([, snap]) => snap?.instanceAuthorityVersion === INSTANCE_AUTHORITY_VERSION
        && snap?.version === BASS_ANALYSIS_CONTRACT_VERSION
        && snap?.metricSchemaVersion === RP22_BASS_METRIC_SCHEMA_VERSION
    )
  );

  const snapshotCurrent = currentFingerprint && validSnapshots[currentFingerprint]?.job?.resultFingerprint === currentFingerprint
    ? validSnapshots[currentFingerprint] : null;
  // Bank rescue — consult target_cache.targets before declaring anything stale.
  // The completed-snapshot map is capped, but the P14 target bank in the SAME
  // cache record holds every verified contract for this design. A persisted
  // current_fingerprint the bank still holds is a real saved contract: the
  // parent row's stale/updating flag is metadata written when the identity was
  // produced, not evidence that the design moved on.
  const bankCandidate = currentFingerprint
    ? findSavedContractForFingerprint({ bankTargets, fingerprint: currentFingerprint }).contract
    : null;
  const bankCurrent = bankCandidate
    && bankCandidate.instanceAuthorityVersion === INSTANCE_AUTHORITY_VERSION
    && bankCandidate.version === BASS_ANALYSIS_CONTRACT_VERSION
    && bankCandidate.metricSchemaVersion === RP22_BASS_METRIC_SCHEMA_VERSION
    ? bankCandidate
    : null;
  // A compact map entry may omit its completion timestamp. The verified bank
  // contract for this exact pointer is the intact authority, not a timestamp
  // borrowed from a different result.
  const matchingCurrent = snapshotCurrent && !snapshotCurrent.job?.completedAtMs
    && bankCurrent?.job?.completedAtMs && isAuthoritativeBassContract(bankCurrent)
    ? bankCurrent : (snapshotCurrent || bankCurrent || null);
  // Reconcile contradictory parent metadata on hydration. A matching child
  // that independently satisfies the full authoritative contract must win
  // over a stale/updating parent flag; otherwise an already-complete result
  // remains visible in Bass Simulation but is withheld from Design Rating.
  // Invalid or incomplete matching children still follow the parent status.
  //
  // Status self-lock fix: a persisted parent status of "stale" is parent
  // metadata written when the physical design changed. When the CURRENT
  // fingerprint's own authoritative snapshot is present, the stale flag is
  // contradicted by the snapshot itself — it must not permanently withhold a
  // valid result. Promote the row to "complete" for every downstream
  // readiness/publication decision below. A genuine design change makes the
  // current fingerprint differ from the snapshot key, so matchingCurrent is
  // null and the stale status still stands.
  const stalePromoted = state.status === "stale" && isAuthoritativeBassContract(matchingCurrent);
  const effectiveStatus = stalePromoted ? "complete" : state.status;
  const current = effectiveStatus === "complete"
    ? matchingCurrent
    : (isAuthoritativeBassContract(matchingCurrent) ? matchingCurrent : null);
  // ── Single Published Engineering Contract ──
  // During UPDATING/STALE/FAILED, preserve the last published contract as
  // `contract`. When the current fingerprint has no matching snapshot (new
  // calculation in progress), fall back to the most recent valid snapshot.
  // The authorityStatus reflects the lifecycle state (UPDATING/STALE), but
  // the contract remains visible — matching the in-memory store semantics.
  // There is no second `staleContract` authority path.
  const fallbackContract = !current
    ? [...Object.values(validSnapshots), ...Object.values(bankTargets || {})]
        .filter((snapshot) => snapshot?.instanceAuthorityVersion === INSTANCE_AUTHORITY_VERSION
          && isStructurallyCompleteBassContract(snapshot))
        .sort((left, right) => Number(right?.job?.completedAtMs || 0) - Number(left?.job?.completedAtMs || 0))[0] || null
    : null;
  const contract = current || fallbackContract;
  const structurallyComplete = isStructurallyCompleteBassContract(contract);
  const authoritative = isAuthoritativeBassContract(contract);
  const exportable = isExportableBassContract(contract);
  const publicationRejectionReason = structurallyComplete && !authoritative
    ? (contract?.metricPublication?.publicationRejectionReason || "metric-publication-invalid")
    : null;
  // authorityStatus: AUTHORITATIVE/NOT_VERIFIED only when status is "complete"
  // AND the contract is the matching current fingerprint. During
  // UPDATING/STALE, the contract is preserved for visibility but
  // authorityStatus reflects the lifecycle state — the contract is the last
  // published result, not the current authority.
  const isCurrentAuthority = structurallyComplete && effectiveStatus === "complete" && contract === matchingCurrent;
  const authorityStatus = isCurrentAuthority
    ? (authoritative ? BASS_AUTHORITY_STATUS.AUTHORITATIVE : BASS_AUTHORITY_STATUS.NOT_VERIFIED)
    : (effectiveStatus === "uncalculated" && !structurallyComplete
      ? BASS_AUTHORITY_STATUS.UNCALCULATED
      : effectiveStatus === "stale"
        ? BASS_AUTHORITY_STATUS.STALE
        : BASS_AUTHORITY_STATUS.UPDATING);
  return {
    projectId: String(projectId || "free"),
    status: isCurrentAuthority ? "complete" : (effectiveStatus === "uncalculated" && !structurallyComplete ? "uncalculated" : effectiveStatus === "stale" ? "stale" : "updating"),
    authorityStatus,
    currentFingerprint,
    // Which saved store the current authority came from — proof for diagnostics.
    authoritySource: contract === bankCurrent ? "target_cache" : (snapshotCurrent ? "completed_by_fingerprint" : null),
    contract: structurallyComplete ? contract : null,
    structurallyComplete,
    // A valid historical fallback does not verify the requested result.
    authoritative: isCurrentAuthority && authoritative,
    exportable: isCurrentAuthority && exportable,
    publicationRejectionReason,
  };
}
import { buildComplianceBassPresentation } from "@/components/room/bass/bassCompliancePresentation";
import { p19LowestSeat, p19RspResult } from "@/components/room/bass/p19SeatPresentation";
import { buildP20SeatRows, p20WorstSeat, p20BestPrimarySeat } from "@/components/room/bass/p20SeatPresentation";
import { formatP14Capability, formatP14BasisLabel, normalizeP14TargetBasis } from "@/components/utils/p14CapabilityAuthority";
import { assessP18Extension, formatP18TargetBasisDetail, normalizeP18TargetBasis } from "@/components/utils/p18ExtensionAuthority";
import { formatP18TargetExplanationDetail } from "@/components/room/bass/p18SelectedTargetExplanation";
import { formatBassParameterValue } from "@/components/room/bass/bassParameterValueFormatter";
import { BASS_LIFECYCLE_STATE, BASS_LIFECYCLE_COPY, isBassLifecycleCalculating } from "./bassCalculationLifecycle";

// Re-export so existing consumers (bassResultsPresentationFixtures, seatHudPresentation)
// can still import formatBassParameterValue from this module without changes.
export { formatBassParameterValue };

const PARAM_KEYS = ["p14", "p18", "p19", "p20"];

const isFiniteNumber = (value) => value !== null
  && value !== undefined
  && value !== ""
  && typeof value !== "boolean"
  && Number.isFinite(Number(value));
const secondsSince = (startedAtMs, nowMs) => Number.isFinite(startedAtMs)
  ? Math.max(0, Math.floor((nowMs - startedAtMs) / 1000))
  : 0;

function readyMatchesCurrent(result) {
  const requested = result?.job?.currentJobFingerprint;
  const completed = result?.job?.resultFingerprint;
  return !!requested && completed === requested && !!result?.selectedCandidate;
}

function parameterLabel(key, result) {
  if (key === "p14") return "Estimated LFE Capability";
  if (key === "p18") return "Bass Extension";
  if (key === "p19") return "P19 Response Fit";
  if (key === "p20") return "Seat Consistency";
  return key.toUpperCase();
}

function readyPill(key, parameter, result) {
  const label = parameterLabel(key, result);
  if (parameter?.status === "not_applicable") return { label, resultText: "N/A", text: `${label} N/A`, level: "N/A" };
  if (parameter?.status === "error") return { label, resultText: "Error", text: `${label} error`, level: "—" };
  if (parameter?.level == null) return { label, resultText: "—", text: `${label} —`, level: "—" };
  const grade = parameter.level === 0 ? "FAIL" : `L${parameter.level}`;
  const value = formatBassParameterValue(key, parameter.value);
  if (key === "p14") {
    // P14 pill reports the USER-SELECTED target level and target dB. Available
    // capability is separate and shown in the detail line, never as the level.
    const resultText = `${grade}${value ? ` · ${value}` : ""}`;
    return { label: "P14 Bass SPL", resultText, text: `P14 Bass SPL ${resultText}`, level: grade, detail: parameter.targetBasisDetail || null };
  }
  return {
    label,
    resultText: `${grade}${value ? ` · ${value}` : ""}`,
    text: `${label} ${grade}${value ? ` · ${value}` : ""}`,
    level: grade,
    detail: null,
  };
}

export function formatBassResults(result, nowMs = Date.now(), seatId = null) {
  const status = result?.job?.status || "idle";
  const timerStart = result?.job?.startedAtMs ?? result?.job?.queuedAtMs;
  const elapsedSeconds = secondsSince(timerStart, nowMs);
  const isQueued = status === "queued";
  const isUpdating = ["stale", "calculating", "running"].includes(status) ||
    (["ready", "complete"].includes(status) && !readyMatchesCurrent(result));
  const isReady = ["ready", "complete"].includes(status) && readyMatchesCurrent(result);
  const parameters = result?.productAnalysis?.parameters || {};
  const pills = Object.fromEntries(PARAM_KEYS.map((key) => {
    const label = parameterLabel(key, result);
    if (isQueued) return [key, { label, resultText: "Queued", text: `${label} Queued`, level: "—" }];
    if (isUpdating) return [key, { label, resultText: `Updating · ${elapsedSeconds} s`, text: `${label} Updating · ${elapsedSeconds} s`, level: "—" }];
    if (status === "error") return [key, { label, resultText: "Error", text: `${label} error`, level: "—" }];
    if (!isReady) return [key, { label, resultText: "—", text: `${label} —`, level: "—" }];
    return [key, readyPill(key, parameters[key], result)];
  }));

  let statusText = "Waiting for complete design";
  if (isQueued) statusText = "Analysis queued";
  if (isUpdating) statusText = `Updating bass analysis · ${elapsedSeconds} s`;
  if (isReady) statusText = result?.job?.message
    || (result?.job?.cacheStatus === "hit" ? "Restored from cache" : "Analysis ready");
  if (status === "error") statusText = result?.job?.errorMessage || "Analysis failed · Retry";

  return {
    pills,
    statusText,
    isReady,
    isUpdating,
    elapsedSeconds,
    selectedMode: result?.selectedMode || "balanced",
    parameterValues: Object.fromEntries(PARAM_KEYS.map((key) => [key, parameters[key]?.value ?? null])),
    resultFingerprint: result?.job?.resultFingerprint || null,
    selectedCandidateId: result?.selectedCandidateId || null,
  };
}

/**
 * Official publication-gated bass result formatter.
 *
 * Only a canonically published completed result (metricPublication.
 * canonicalMetricPublicationValid === true AND authority AUTHORITATIVE)
 * may be presented as an official RP22 P14/P18/P19/P20 result.
 *
 * Persistent visibility: during calculation with a published result, the
 * last published values remain visible (greyed via isCalculatingWithPublishedResult)
 * and the status shows "Calculating updated result…". Only when there is no
 * published result (first-ever calculation) do pills show "Calculating…".
 *
 * P19 headline is the canonical RSP result: RP22 level + deviation value.
 * P20 headline is the authoritative project P20 level + deviation value.
 * Per-seat P20 results remain in the P20 — All Seats grid below.
 * When stale (design changed, previous result exists), all four pills
 * retain their previous values and carry a `stale: true` flag so the UI
 * can mark them "OUT OF DATE".
 *
 * @param {object} completedBassAuthority - from useCompletedBassAuthority(scopeId)
 * @param {object} lifecycle - controller lifecycle snapshot
 * @param {Array} seatingPositions - appState.seatingPositions for seat priority
 * @param {number} nowMs - current timestamp for elapsed timer
 * @param {object} displayBasis - current P14/P18 grading bases
 * @param {object|null} p19SeatAuthority - published canonical P19 seat authority
 */
export function formatOfficialBassResults(completedBassAuthority, lifecycle = null, seatingPositions = [], nowMs = Date.now(), noP14TargetSelected = false, displayBasis = {}, p19SeatAuthority = null, bassLifecycleState = null) {
  const presentation = buildComplianceBassPresentation({ completedBassAuthority });
  const { publicationVerified, parameters } = presentation;
  const contract = completedBassAuthority?.contract || null;
  const activeP14Basis = normalizeP14TargetBasis(
    displayBasis?.p14TargetBasis || contract?.productAnalysis?.parameters?.p14?.targetBasis,
  );
  const activeP18Basis = normalizeP18TargetBasis(
    displayBasis?.p18TargetBasis || contract?.productAnalysis?.parameters?.p18?.targetBasis,
  );

  const authorityStatus = completedBassAuthority?.authorityStatus || "UNCALCULATED";
  const lifecycleStatus = lifecycle?.status || "idle";
  // Unified lifecycle is the SOLE authority for calculation state.
  // No fallback to raw controller status — bassLifecycleState is always
  // provided by BassBackgroundAnalysisOwner.
  const effectiveLifecycleState = bassLifecycleState || BASS_LIFECYCLE_STATE.IDLE;
  const savingPrediction = completedBassAuthority?.verifiedPrediction === true
    && publicationVerified === true && effectiveLifecycleState === BASS_LIFECYCLE_STATE.PREPARING
    && !!contract?.job?.resultFingerprint
    && completedBassAuthority.currentFingerprint === contract.job.resultFingerprint;
  const reviewingInstalled = completedBassAuthority?.showInstalled === true
    && publicationVerified === true && effectiveLifecycleState === BASS_LIFECYCLE_STATE.SEARCHING
    && !!contract?.job?.resultFingerprint
    && completedBassAuthority.currentFingerprint === contract.job.resultFingerprint;
  const isCalculating = !reviewingInstalled && !savingPrediction && isBassLifecycleCalculating(effectiveLifecycleState);
  const timerStart = lifecycle?.startedAtMs ?? lifecycle?.queuedAtMs;
  const elapsedSeconds = secondsSince(timerStart, nowMs);

  // ── UNSELECTED state — takes precedence over all other states. ──
  // When P14 is genuinely unselected, no calculation is running, pending,
  // or failed. Show a neutral "Select Bass Target" state — never
  // "Calculating…", "NOT VERIFIED", or "FAIL". Old completed authority from
  // a previous target selection is NOT surfaced as current.
  if (noP14TargetSelected) {
    const unselectedPill = (label) => ({
      label,
      resultText: "Select Bass Target",
      text: `${label} Select Bass Target`,
      level: "—",
      detail: null,
    });
    return {
      pills: {
        p14: unselectedPill("P14 Bass SPL"),
        p18: unselectedPill("P18 Extension"),
        p19: unselectedPill("P19 Response Fit"),
        p20: unselectedPill("P20 Seat Consistency"),
      },
      statusText: "Select Bass Target",
      isReady: false,
      isUpdating: false,
      isNotVerified: false,
      isUnselected: true,
      elapsedSeconds: 0,
      selectedMode: contract?.selectedMode || "balanced",
      parameterValues: { p14: null, p18: null, p19: null, p20: null },
      resultFingerprint: null,
      selectedCandidateId: null,
      perSeatP19Results: [],
      perSeatP20Results: [],
      p19SeatAuthority: null,
      p19Rows: [],
      p20Rows: [],
      p19Rsp: null,
      p19Lowest: null,
      p20BestPrimary: null,
      p20Lowest: null,
      publicationVerified: false,
    };
  }

  // Determine the display state
  const isAuthoritative = publicationVerified === true;
  const isNotVerified = authorityStatus === "NOT_VERIFIED";
  const isUpdating = ["UPDATING", "LOADING"].includes(authorityStatus) || isCalculating;
  const isStale = effectiveLifecycleState === BASS_LIFECYCLE_STATE.STALE_NEEDS_RECALCULATION;
  const isBlocked = authorityStatus === "BLOCKED";
  const isError = effectiveLifecycleState === BASS_LIFECYCLE_STATE.FAILED;
  const isUncalculated = authorityStatus === "UNCALCULATED" && !isCalculating;
  // LIMITED: P14 capability below the requested target. The calculation is
  // terminal (not pending), but P18/P19/P20 were not evaluated. Treat like
  // p14Failed for downstream gating, but with a distinct status label.
  const isLimited = authorityStatus === "LIMITED";

  // P14 FAIL → P18/P19/P20 not evaluated at the requested operating point.
  // Declared early — used by per-seat gating below. A LIMITED contract also
  // has P14 pass === false, so include it in the p14Failed gating.
  const p14Failed = (isAuthoritative || isLimited) && contract?.productAnalysis?.parameters?.p14?.pass === false;

  // Per-seat arrays are publication-gated AND suppressed while calculating
  // or stale. When a calculation is in progress OR the previous result is
  // stale (design changed), old results must NOT be presented as current:
  // the pills and per-seat grids clear to "—" / "Calculating…" instead.
  // The previous result is never displayed alongside the calculation
  // message, and stale bass never influences the visible levels.
  const hasPublishedResult = isAuthoritative && !p14Failed;
  const isCalculatingWithPublished = isCalculating && hasPublishedResult;
  const resultsVisible = hasPublishedResult && !isCalculating && !isStale;
  const publishedP19SeatAuthority = resultsVisible ? p19SeatAuthority : null;
  const perSeatP19Results = publishedP19SeatAuthority?.seats || [];
  const perSeatP20Results = resultsVisible ? (presentation.perSeatP20Results || []) : [];
  const p19Rows = publishedP19SeatAuthority?.rows || [];
  const p20Rows = resultsVisible ? buildP20SeatRows(seatingPositions, perSeatP20Results) : [];

  // P19 compact: RSP + lowest seat (internal authority — presented as coverage summary)
  const p19Rsp = resultsVisible ? p19RspResult(contract?.productAnalysis?.parameters?.p19) : null;
  const p19Lowest = resultsVisible ? p19LowestSeat(p19Rows) : null;

  // P20 compact: best Primary + lowest seat (internal authority — presented as coverage summary)
  const p20BestPrimary = resultsVisible ? p20BestPrimarySeat(p20Rows) : null;
  const p20Lowest = resultsVisible ? p20WorstSeat(p20Rows) : null;

  const pills = {};

  // P14 — USER-SELECTED target level and target dB (authoritative or LIMITED).
  // Available capability is shown separately in the detail line. The capability
  // never overwrites the user's selected target. When the target is NOT
  // achievable, the pill shows strict FAIL + Available max — never a downgraded
  // level. A LIMITED contract also has P14 data (pass === false) and should
  // display the same FAIL pill. During calculation or when stale, the previous
  // P14 value is cleared — it must never be presented as current.
  if ((isAuthoritative || isLimited) && !isCalculating && !isStale) {
    const source = contract?.productAnalysis?.parameters?.p14;
    const selectedLevel = source?.selectedLevel ?? source?.level;
    const selectedTargetDb = source?.selectedTargetDb ?? source?.requestedTargetDb ?? source?.value;
    const availableCapabilityDb = source?.achievedCapabilityDb ?? source?.availableCapabilityDb ?? null;
    const targetAchievable = source?.pass === true;

    const detailParts = [];
    if (source?.targetBasis) detailParts.push(`Target basis: ${formatP14BasisLabel(source.targetBasis)}`);

    if (targetAchievable === false) {
      // P14 FAIL — strict: show FAIL, not a downgraded level. Available max
      // is shown so the designer knows what the system can actually achieve.
      detailParts.push("Target not achieved");
      if (isFiniteNumber(availableCapabilityDb)) detailParts.push(`Available: ${formatP14Capability(availableCapabilityDb)}`);
      pills.p14 = {
        label: "P14 Bass SPL",
        resultText: "FAIL",
        text: "P14 Bass SPL FAIL",
        level: "FAIL",
        detail: detailParts.join(" · "),
        stale: isStale,
      };
    } else {
      // P14 PASS — show the selected level and target dB.
      const levelText = Number.isFinite(selectedLevel) && selectedLevel > 0 ? `L${selectedLevel}` : "—";
      const valueText = isFiniteNumber(selectedTargetDb) ? formatBassParameterValue("p14", selectedTargetDb) : "—";
      const resultText = valueText !== "—" ? `${levelText} · ${valueText}` : "—";
      if (isFiniteNumber(availableCapabilityDb)) detailParts.push(`Available: ${formatP14Capability(availableCapabilityDb)}`);
      pills.p14 = {
        label: "P14 Bass SPL",
        resultText,
        text: `P14 Bass SPL ${resultText}`,
        level: valueText !== "—" ? levelText : "—",
        detail: detailParts.join(" · "),
        stale: isStale,
      };
    }
  } else {
    pills.p14 = { label: "P14 Bass SPL", resultText: officialStateText(authorityStatus, isCalculating), text: `P14 Bass SPL ${officialStateText(authorityStatus, isCalculating)}`, level: "—" };
  }

  // P18 — dynamically regrade the achieved extension for the current display
  // basis without changing fingerprints, workers, authority or cached curves.
  // The strip states the calculated -3 dB point itself: no greater-than or
  // less-than wording. When the authority flags the result as floor-bounded
  // (response still above -3 dB at the validity floor) the detail line and the
  // graph marker say so in plain language, so nothing is overstated.
  // LIMITED contracts have no P18 data (P14 failed → P18 not evaluated).
  if (resultsVisible) {
    const source = contract?.productAnalysis?.parameters?.p18;
    const achievedValue = isFiniteNumber(source?.value) ? Number(source.value) : null;
    const assessment = assessP18Extension(achievedValue, activeP18Basis);
    const levelText = assessment.levelLabel || "FAIL";
    const valueText = isFiniteNumber(achievedValue)
      ? formatBassParameterValue("p18", achievedValue)
      : "";
    const resultText = valueText ? `${levelText} · ${valueText}` : "—";
    // The extension is measured at a specific LFE output target, and the branch
    // that limits it is part of the result. When the authority published that
    // explanation, show it; otherwise keep the plain threshold table.
    const explanationDetail = formatP18TargetExplanationDetail(
      source?.p18SelectedTarget,
      activeP18Basis === "recommended" ? "Recommended" : "Minimum",
    );
    pills.p18 = {
      label: "P18 Extension",
      resultText,
      text: `P18 Extension ${resultText}`,
      level: valueText ? levelText : "—",
      detail: explanationDetail || formatP18TargetBasisDetail(activeP18Basis),
      stale: isStale,
    };
  } else if (p14Failed && !isCalculating && !isStale) {
    // P14 FAIL (or LIMITED) → P18 FAIL. Internally P18 was not evaluated because
    // the selected P14 operating target is unattainable; the dealer-facing
    // pill shows strict FAIL, not "Not evaluated". Suppressed while calculating
    // or stale so a previous fail never masquerades as current.
    pills.p18 = { label: "P18 Extension", resultText: "FAIL", text: "P18 Extension FAIL", level: "FAIL", detail: "P14 target not achieved", stale: isStale };
  } else {
    pills.p18 = { label: "P18 Extension", resultText: officialStateText(authorityStatus, isCalculating), text: `P18 Extension ${officialStateText(authorityStatus, isCalculating)}`, level: "—" };
  }

  // P19 — RSP-only authoritative result. One canonical RSP deviation against
  // the target curve. The headline shows the RP22 level and deviation value.
  // Per-seat P19 is not published (P19 is RSP-only). When calculating with no
  // published result, show "Calculating…". When P14 fails (or LIMITED), P19
  // is not evaluated. When stale, the previous result is retained and marked.
  if (resultsVisible) {
    const p19Param = parameters.p19;
    if (p19Param?.isAuthoritative && p19Param?.level && p19Param.level !== "—" && p19Param.valueText) {
      const resultText = `${p19Param.level} · ${p19Param.valueText}`;
      pills.p19 = {
        label: "P19 Response Fit",
        resultText,
        text: `P19 Response Fit ${resultText}`,
        level: p19Param.level,
        detail: null,
        stale: isStale,
      };
    } else {
      pills.p19 = { label: "P19 Response Fit", resultText: "—", text: "P19 Response Fit —", level: "—", stale: isStale };
    }
  } else if (p14Failed && !isCalculating && !isStale) {
    pills.p19 = { label: "P19 Response Fit", resultText: "FAIL", text: "P19 Response Fit FAIL", level: "FAIL", detail: "P14 target not achieved", stale: isStale };
  } else if (isCalculating && !hasPublishedResult) {
    pills.p19 = { label: "P19 Response Fit", resultText: "Calculating…", text: "P19 Response Fit Calculating…", level: "—" };
  } else {
    pills.p19 = { label: "P19 Response Fit", resultText: officialStateText(authorityStatus, isCalculating), text: `P19 Response Fit ${officialStateText(authorityStatus, isCalculating)}`, level: "—" };
  }

  // P20 — per-seat consistency. The headline shows the authoritative project
  // P20 level and deviation. Individual seat results remain in the P20 — All
  // Seats grid below. When calculating with no published result, show
  // "Calculating…". When P14 fails (or LIMITED), P20 is not evaluated.
  // When stale, the previous result is retained and marked.
  if (resultsVisible) {
    const p20Param = parameters.p20;
    const hasP20 = p20Param?.isAuthoritative && p20Param?.level && p20Param.level !== "—" && p20Param.valueText;
    // P20 headline shows "SEAT" — the aggregated level/deviation is NOT shown
    // in the four-result strip. Individual P20 seat results remain in the
    // P20 — All Seats grid below (p20Rows / perSeatP20Results).
    pills.p20 = {
      label: "P20 Seat Consistency",
      resultText: hasP20 ? "SEAT" : "—",
      text: `P20 Seat Consistency ${hasP20 ? "SEAT" : "—"}`,
      level: hasP20 ? "SEAT" : "—",
      detail: null,
      stale: isStale,
    };
  } else if (p14Failed && !isCalculating && !isStale) {
    pills.p20 = { label: "P20 Seat Consistency", resultText: "FAIL", text: "P20 Seat Consistency FAIL", level: "FAIL", detail: "P14 target not achieved", stale: isStale };
  } else if (isCalculating && !hasPublishedResult) {
    pills.p20 = { label: "P20 Seat Consistency", resultText: "Calculating…", text: "P20 Seat Consistency Calculating…", level: "—" };
  } else {
    pills.p20 = { label: "P20 Seat Consistency", resultText: officialStateText(authorityStatus, isCalculating), text: `P20 Seat Consistency ${officialStateText(authorityStatus, isCalculating)}`, level: "—" };
  }

  // Status text — lifecycle display comes from BASS_LIFECYCLE_COPY (sole
  // authority). Engineering-specific text (NOT VERIFIED, P14 capability
  // below target) remains here as it is not a lifecycle state.
  //
  // RESTORING takes precedence over ALL other states — including
  // AUTHORITATIVE / "Performance is current". During a restore transaction
  // the authority may be AUTHORITATIVE (promoted from the in-memory or
  // hydrated target bank), but the user must see "Restoring previous
  // design…" — never "Performance is current" — until the restore settles.
  let statusText = "Waiting for complete design";
  if (effectiveLifecycleState === BASS_LIFECYCLE_STATE.RESTORING) {
    statusText = BASS_LIFECYCLE_COPY[BASS_LIFECYCLE_STATE.RESTORING];
  } else if (reviewingInstalled) {
    statusText = "ADI is checking bass performance.";
  } else if (savingPrediction) {
    statusText = "Calculated — saving so reports and proposals can use it.";
  } else if (isCalculatingWithPublished) {
    statusText = "Analysing updated design…";
  } else if (isCalculating) {
    statusText = `Calculating… · ${elapsedSeconds} s`;
  } else if (isError) {
    statusText = completedBassAuthority?.errorMessage || BASS_LIFECYCLE_COPY[BASS_LIFECYCLE_STATE.FAILED];
  } else if (isStale) {
    statusText = BASS_LIFECYCLE_COPY[BASS_LIFECYCLE_STATE.STALE_NEEDS_RECALCULATION];
  } else if (isNotVerified) {
    statusText = "NOT VERIFIED";
  } else if (isBlocked) {
    statusText = "Waiting for complete design";
  } else if (isLimited) {
    statusText = "P14 capability below target";
  } else if (isAuthoritative) {
    statusText = contract?.job?.message || (contract?.job?.cacheStatus === "hit" ? "Restored from cache" : BASS_LIFECYCLE_COPY[BASS_LIFECYCLE_STATE.COMPLETE]);
  } else if (isUpdating) {
    statusText = `Calculating… · ${elapsedSeconds} s`;
  }

  return {
    pills,
    statusText,
    isReady: isAuthoritative,
    isUpdating: reviewingInstalled || savingPrediction || isUpdating || isCalculating,
    isNotVerified,
    isStale,
    isLimited,
    elapsedSeconds,
    selectedMode: contract?.selectedMode || "balanced",
    parameterValues: Object.fromEntries(PARAM_KEYS.map((key) => [key, parameters[key]?.rawValue ?? parameters[key]?.value ?? null])),
    resultFingerprint: contract?.job?.resultFingerprint || null,
    selectedCandidateId: contract?.selectedCandidateId || null,
    perSeatP19Results,
    perSeatP20Results,
    p19SeatAuthority: publishedP19SeatAuthority,
    p19Rows,
    p20Rows,
    p19Rsp,
    p19Lowest,
    p20BestPrimary,
    p20Lowest,
    publicationVerified,
    isCalculatingWithPublishedResult: isCalculatingWithPublished,
  };
}

function officialStateText(authorityStatus, isCalculating) {
  if (isCalculating) return "Calculating…";
  if (authorityStatus === "STALE") return "Needs recalculation";
  if (authorityStatus === "NOT_VERIFIED") return "NOT VERIFIED";
  if (authorityStatus === "ERROR") return "Error";
  if (authorityStatus === "BLOCKED") return "Waiting…";
  if (authorityStatus === "LIMITED") return "Below Target";
  return "Calculating…";
}

export const engineeringDetailsVisible = (includeDiagnostics) => includeDiagnostics === true;
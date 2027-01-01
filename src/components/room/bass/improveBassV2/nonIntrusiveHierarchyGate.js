// nonIntrusiveHierarchyGate.js
//
// Non-intrusive-first Bass ADI escalation hierarchy.
//
// Post-calculation Bass Optimisation must exhaust the installed-layout
// electronic levers (phase, delay, gain, crossover) BEFORE any physical
// subwoofer or seating movement is considered. Physical movement is a
// last resort: it is eligible when the electronic evaluation has completed
// AND any applicable P19 or P20 group still has a material performance
// limitation (FAIL or L1 — the poorest passing level). A design whose every
// applicable group already performs at L2 or better has no remaining
// limitation to investigate, so no physical search runs. A single poor group
// is enough to permit investigation even when the other parameters perform
// well — ADI investigates the meaningful acoustic problem rather than
// stopping because one parameter already performs well.
//
// Seating movement is assessed independently: it is NOT blocked merely
// because subwoofer placement could not be evaluated, where seating movement
// is independently feasible. A nonexistent secondary seating group is not a
// failed parameter.
//
// A physical recommendation needs meaningful canonical evidence. Retain the
// group-level route and also admit protected, whole-dB seat improvements for
// the existing physical materiality and canonical recommendation checks.
//
// This module is PURE: it reads existing canonical results and diagnostics
// and decides eligibility. It performs no acoustic calculation, no search,
// and no side effect. It does NOT modify RP22 grading thresholds, canonical
// solvers, Stage 1/2, physical validation, safe Apply or publication.
//
// The initial ADI Starting Layout recommendation search (Stage 1/2) is
// OUTSIDE this gate — it continues to evaluate practical front/rear-wall
// positions across eligible subwoofer quantities.

import { readRspP19 } from "./p19Authority.js";
import { isMaterialImprovement } from "./materialityGate.js";
import { PHYSICAL_MATERIAL_DAMAGE_DB } from "./physicalMaterialityGate.js";
import { evaluateProtectedSeatSafety } from "./protectedSeatSafetyAuthority.js";

/** Canonical RP22 level 0..4 (0 = FAIL), or null when unstated. */
function numericLevel(value) {
  if (Number.isInteger(value) && value >= 0 && value <= 4) return value;
  if (value === "FAIL") return 0;
  const match = typeof value === "string" ? value.match(/^L([1-4])$/i) : null;
  return match ? Number(match[1]) : null;
}

/**
 * The worst (minimum) RP22 level among a subset of per-seat P20 rows.
 * Returns null when the subset is empty — a missing metric never satisfies
 * a gate. FAIL (0) is worse than L1 and correctly fails an all-L1 check.
 */
function worstSeatLevel(perSeatP20, primary) {
  const rows = (Array.isArray(perSeatP20) ? perSeatP20 : []).filter((s) => !!s?.isPrimary === primary);
  if (rows.length === 0) return null;
  const levels = rows.map((s) => numericLevel(s?.level)).filter((l) => l != null);
  if (levels.length === 0) return null;
  return Math.min(...levels);
}

/**
 * Read the three escalation-relevant RP22 levels from a confirmed result.
 *
 *   p19Rsp      — aggregate RSP P19 level (always applicable).
 *   p20Primary  — worst P20 level across primary seats (null when none).
 *   p20Secondary — worst P20 level across non-primary seats (null when none).
 *
 * Each is 0..4 (0 = FAIL) or null when unstated/missing. Null never satisfies
 * an L1 gate.
 */
export function readEscalationLevels(result) {
  if (!result) return { p19Rsp: null, p20Primary: null, p20Secondary: null };
  const perSeatP20 = Array.isArray(result?.perSeatP20) ? result.perSeatP20 : [];
  const hasSecondary = perSeatP20.some((s) => s?.isPrimary === false);
  return {
    p19Rsp: readRspP19(result).level,
    p20Primary: worstSeatLevel(perSeatP20, true),
    // P20 Secondary is only applicable when the design has secondary seats.
    // A single-row cinema has no secondary seats: Secondary is not a gate.
    p20Secondary: hasSecondary ? worstSeatLevel(perSeatP20, false) : "not_applicable",
  };
}

/**
 * Whether all APPLICABLE escalation levels are explicitly L1.
 *
 * P19 RSP and P20 Primary are always required. P20 Secondary is required only
 * when the design has secondary seats. A level of null, undefined, FAIL (0)
 * or L2/L3/L4 never satisfies the gate.
 *
 * Retained for callers that still ask the all-L1 question; the placement and
 * seating gates below no longer require it — they ask whether ANY applicable
 * group still has a material limitation instead.
 */
export function isAllL1(levels) {
  if (!levels) return false;
  const required = [];
  if (levels.p19Rsp !== "not_applicable") required.push(levels.p19Rsp);
  if (levels.p20Primary !== "not_applicable") required.push(levels.p20Primary);
  if (levels.p20Secondary !== "not_applicable") required.push(levels.p20Secondary);
  if (required.length === 0) return false;
  return required.every((l) => l === 1);
}

/**
 * The applicable escalation levels, excluding not_applicable groups.
 * Returns an empty array when no group is applicable.
 */
function applicableLevels(levels) {
  if (!levels) return [];
  const required = [];
  if (levels.p19Rsp !== "not_applicable") required.push(levels.p19Rsp);
  if (levels.p20Primary !== "not_applicable") required.push(levels.p20Primary);
  if (levels.p20Secondary !== "not_applicable") required.push(levels.p20Secondary);
  return required;
}

/**
 * Whether ANY applicable P19 or P20 group still has a material performance
 * limitation — FAIL (0) or L1 (the poorest passing level).
 *
 * A design whose every applicable group already performs at L2 or better has
 * no remaining limitation to investigate, so no physical search is eligible.
 * A single poor group is enough to permit investigation even when the other
 * parameters perform well. A missing (null) level on any applicable group is
 * incomplete evidence: the limitation cannot be assessed, so the gate closes
 * rather than search on incomplete evidence. A nonexistent secondary seating
 * group (not_applicable) is not a failed parameter and never blocks the gate.
 */
export function hasMaterialLimitation(levels) {
  const required = applicableLevels(levels);
  if (required.length === 0) return false;
  // Missing evidence on any applicable group blocks: the limitation cannot be
  // assessed, so a physical search is never run on incomplete evidence.
  if (required.some((l) => l == null)) return false;
  return required.some((l) => l === 0 || l === 1);
}

/**
 * Why the physical gate closed, for the run's own diagnostics. Returns null
 * when the gate is open (eligible). The reason is preserved with the run so a
 * terminal record can state why a physical search was not eligible, instead
 * of guessing.
 */
export function physicalEligibilityReason(levels) {
  const required = applicableLevels(levels);
  if (required.length === 0) return "no-applicable-groups";
  if (required.some((l) => l == null)) return "missing-evidence";
  if (required.every((l) => l >= 2)) return "no-material-limitation";
  return null;
}

/** Eligibility for post-calculation subwoofer placement search. */
export function isPhysicalPlacementEligible(bestElectronicResult) {
  return hasMaterialLimitation(readEscalationLevels(bestElectronicResult));
}

/**
 * Eligibility for seating movement. Assessed on the best available confirmed
 * result (the practical placement result when one was confirmed, otherwise
 * the electronic result). Seating movement is NOT blocked merely because
 * subwoofer placement could not be evaluated — where seating movement is
 * independently feasible it is assessed on its own baseline.
 */
export function isSeatingEligible(bestPracticalResult) {
  return hasMaterialLimitation(readEscalationLevels(bestPracticalResult));
}

/**
 * Whether an electronic search category genuinely completed for the current
 * design. A dispatched, skipped (for a non-applicable design), cancelled or
 * failed search is NOT complete. "skipped" is complete ONLY when it means the
 * lever is not applicable to this design (a valid terminal state), not when it
 * means "not run".
 *
 * @param {object} diagnostics - { status, error, valid, searchStatus, ... }
 * @returns {{ complete: boolean, reason: string|null }}
 */
export function electronicCategoryCompleted(diagnostics) {
  if (!diagnostics) return { complete: false, reason: "missing-diagnostics" };
  if (diagnostics.error) return { complete: false, reason: "error" };
  // Stale or cancelled: the search did not reach a terminal state.
  if (diagnostics.status === "stale" || diagnostics.status === "cancelled") {
    return { complete: false, reason: diagnostics.status };
  }
  if (diagnostics.status === "incomplete" || diagnostics.status === "not_run") {
    return { complete: false, reason: diagnostics.status };
  }
  // "skipped" is a valid terminal state ONLY when the lever is not applicable
  // to this design (e.g. no independently adjustable group). The grouped
  // searches set status="skipped" with a grouping reason in that case.
  if (diagnostics.status === "skipped") {
    // A skipped search with no grouping reason is "not run", not "not applicable".
    const notApplicable = diagnostics.groupingStatus === "skipped"
      || diagnostics.searchStatus === "skipped"
      || diagnostics.gainAdjustable === false
      || !!diagnostics.grouping;
    return notApplicable
      ? { complete: true, reason: "not-applicable" }
      : { complete: false, reason: "skipped-not-run" };
  }
  // completed-shortlist / completed / done: a stage that was entered is NOT
  // complete merely because it ran. Require canonical confirmation evidence —
  // at least one candidate was canonically confirmed OR explicitly validated.
  // Screening or retention alone is not proof of a genuine evaluation.
  const confirmed = Number(diagnostics.confirmed || 0);
  const valid = Number(diagnostics.valid || 0);
  if (confirmed > 0 || valid > 0) return { complete: true, reason: null };
  return { complete: false, reason: "no-confirmation-evidence" };
}

/**
 * Whether the supported installed-layout electronic levers have genuinely
 * finished. Phase, delay and gain must each be complete. Crossover is
 * complete only when its diagnostics demonstrate actual crossover coverage
 * — completion of the combined stage alone is NOT proof of crossover.
 */
export function electronicsCompleted({ phaseDiagnostics, calibrationDiagnostics, gainDiagnostics, crossoverDiagnostics } = {}) {
  const reasons = [];
  const phase = electronicCategoryCompleted(phaseDiagnostics);
  if (!phase.complete) reasons.push(`phase:${phase.reason}`);
  const delay = electronicCategoryCompleted(calibrationDiagnostics);
  if (!delay.complete) reasons.push(`delay:${delay.reason}`);
  const gain = electronicCategoryCompleted(gainDiagnostics);
  if (!gain.complete) reasons.push(`gain:${gain.reason}`);
  // Crossover: optional. When diagnostics are present, require genuine
  // coverage (candidates screened / tested), not merely a combined-stage flag.
  if (crossoverDiagnostics != null) {
    const coverage = crossoverGenuinelyCompleted(crossoverDiagnostics);
    if (!coverage.complete) reasons.push(`crossover:${coverage.reason}`);
  }
  return { complete: reasons.length === 0, reasons };
}

/**
 * Crossover is genuinely complete only when its diagnostics show actual
 * crossover search coverage — candidates screened/tested/confirmed — or an
 * explicit "not applicable" terminal state. Completion of the combined
 * optimisation stage alone is NOT proof that crossover was tested.
 */
export function crossoverGenuinelyCompleted(diagnostics) {
  if (!diagnostics) return { complete: false, reason: "missing-diagnostics" };
  if (diagnostics.error) return { complete: false, reason: "error" };
  // Stale or cancelled: the search did not reach a terminal state.
  if (diagnostics.status === "stale" || diagnostics.status === "cancelled") {
    return { complete: false, reason: diagnostics.status };
  }
  // Genuine not-applicable: no combined LCR/subwoofer response is available.
  // Crossover cannot be tested — this is a legitimate terminal state, not an
  // unattempted search. Do not describe an unattempted crossover as tested.
  if (diagnostics.status === "unavailable" || diagnostics.status === "not_applicable") {
    return { complete: true, reason: "not-applicable" };
  }
  // A skipped search without an unavailable reason was never attempted.
  if (diagnostics.status === "skipped") {
    return { complete: false, reason: "skipped-not-run" };
  }
  // completed / no_safe_improvement: require canonical confirmation evidence.
  // Screening alone (candidates generated but never canonically confirmed) is
  // NOT a genuine evaluation. A search that confirmed and then rejected every
  // candidate is still genuinely complete — it does not need a winner.
  const confirmed = Number(diagnostics.confirmed || 0);
  if (confirmed > 0) return { complete: true, reason: null };
  const screened = Number(diagnostics.crossoverCandidates || diagnostics.screened || 0);
  if (screened > 0) return { complete: false, reason: "screened-not-confirmed" };
  return { complete: false, reason: "no-coverage" };
}

/**
 * Whether a candidate delivers a genuine RP22 Level improvement over the
 * baseline on any of the three applicable escalation metrics, without
 * regressing any applicable metric. A same-level dB-only improvement is NOT
 * a genuine level improvement.
 *
 * Fail-count reduction (a FAIL seat becoming L1) is a level improvement:
 * the worst-case P20 Primary or Secondary level rises from 0.
 */
export function hasGenuineLevelImprovement(baseline, candidate) {
  if (!baseline || !candidate) return false;
  const before = readEscalationLevels(baseline);
  const after = readEscalationLevels(candidate);
  const metrics = ["p19Rsp", "p20Primary", "p20Secondary"];
  let improved = false;
  for (const key of metrics) {
    if (before[key] === "not_applicable" || after[key] === "not_applicable") continue;
    const b = before[key];
    const a = after[key];
    if (b == null || a == null) return false; // missing evidence never qualifies
    if (a > b) improved = true;
    if (a < b) return false; // regression on any applicable metric disqualifies
  }
  return improved;
}

// Commercial comparison only. Do not change the authoritative RP22 grade,
// raw transfer response, assessment or requested operating-point check.
function wholeDesignValue(value) {
  return Number.isFinite(value) ? Math.floor(Math.abs(value) + 1e-9) : null;
}

function levelPreserved(before, after) {
  const b = numericLevel(before), a = numericLevel(after);
  return b != null && a != null && a >= b;
}

/** P14 capability: retain the real grade and compare whole-dB capability. */
function hasP14Regression(baseline, candidate) {
  const baseAchieved = wholeDesignValue(baseline?.p14AchievedDb);
  const candAchieved = wholeDesignValue(candidate?.p14AchievedDb);
  const baseLevel = numericLevel(baseline?.p14AchievedLevel);
  const candLevel = numericLevel(candidate?.p14AchievedLevel);
  if (baseLevel != null && candLevel != null && candLevel < baseLevel) return true;
  if (baseAchieved != null && candAchieved != null && candAchieved < baseAchieved) return true;
  if (candidate?.requestedP14Pass === false) return true;
  if (candidate?.p14NotAchievedReason && !baseline?.p14NotAchievedReason) return true;
  return false;
}

/**
 * The additional seating-improvement route is deliberately conservative.
 * Match actual seats, preserve every canonical grade and the full-precision
 * safety vetoes, and require a better whole-dB result, primary seats first.
 * The downstream physical materiality gate still decides whether movement
 * is commercially worthwhile (a genuine level gain or the existing 6 dB rule).
 */
function hasProtectedWholeDbSeatImprovement(baseline, candidate) {
  // Unlike the legacy group route, this additional route requires complete
  // confirmed capability evidence; the exact output safety authority remains
  // the final arbiter in confirmedRecommendationSelection.
  if (candidate.requestedP14Pass !== true || candidate.physicalValidation?.passed !== true
    || candidate.p14NotAchievedReason || !Number.isFinite(candidate.p14TargetDb)
    || !Number.isFinite(candidate.operatingOutputDb)
    || !Number.isFinite(candidate.p14AchievedDb)
    || candidate.operatingOutputDb < candidate.p14TargetDb - 1e-7
    || candidate.p14AchievedDb < candidate.p14TargetDb - 1e-7
    || !Number.isFinite(baseline.p14AchievedDb)
    || !levelPreserved(baseline.p14AchievedLevel, candidate.p14AchievedLevel)) return false;

  for (const field of ["achievedP19Level", "achievedP20Level", "p18AchievedLevel"]) {
    if (!levelPreserved(baseline[field], candidate[field])) return false;
  }
  // Extension and RSP deviation are lower-is-better design values.
  for (const field of ["achievedP18Hz", "achievedP19VariationDb"]) {
    const b = wholeDesignValue(baseline[field]), a = wholeDesignValue(candidate[field]);
    if (b == null || a == null || a > b) return false;
  }

  const before = baseline.perSeatP20 || [], after = candidate.perSeatP20 || [];
  const byId = new Map(before.map(seat => [String(seat.seatId), seat]));
  if (!before.length || before.length !== after.length || byId.size !== before.length
    || new Set(after.map(seat => String(seat.seatId))).size !== after.length) return false;
  const pairs = [];
  for (const seat of after) {
    const old = byId.get(String(seat.seatId));
    if (!old || !!seat.isPrimary !== !!old.isPrimary || !levelPreserved(old.level, seat.level)
      || !Number.isFinite(old.variationDbRaw) || !Number.isFinite(seat.variationDbRaw)
      || seat.variationDbRaw > old.variationDbRaw + PHYSICAL_MATERIAL_DAMAGE_DB) return false;
    pairs.push({ primary: !!seat.isPrimary,
      before: wholeDesignValue(old.variationDbRaw), after: wholeDesignValue(seat.variationDbRaw) });
  }
  if (!evaluateProtectedSeatSafety(candidate, baseline).safe) return false;

  const primary = pairs.filter(pair => pair.primary);
  if (!primary.length) return false;
  const summary = group => ({
    beforeWorst: Math.max(...group.map(pair => pair.before)),
    afterWorst: Math.max(...group.map(pair => pair.after)),
    beforeTotal: group.reduce((total, pair) => total + pair.before, 0),
    afterTotal: group.reduce((total, pair) => total + pair.after, 0),
  });
  const p = summary(primary), all = summary(pairs);
  if (p.afterWorst > p.beforeWorst || p.afterTotal > p.beforeTotal || all.afterWorst > all.beforeWorst) return false;
  const improved = group => group.afterWorst < group.beforeWorst
    || (group.afterWorst === group.beforeWorst && group.afterTotal < group.beforeTotal);
  const primaryUnchanged = primary.every(pair => pair.after === pair.before);
  return pairs.some(pair => pair.after < pair.before)
    && (improved(p) || (primaryUnchanged && improved(all)));
}

/**
 * The established group-level route remains valid. The new whole-dB route
 * admits a protected individual-seat or same-level improvement to canonical
 * selection, which retains the stricter physical materiality and safety gates.
 * Electronic candidates are NOT subject to this filter.
 */
export function isPhysicalRecommendationAcceptable(baseline, candidate) {
  if (!baseline || !candidate || hasP14Regression(baseline, candidate)) return false;
  const material = isMaterialImprovement(baseline, candidate);
  if (material?.material && hasGenuineLevelImprovement(baseline, candidate)) return true;
  if (material?.valid === false) return false;
  return hasProtectedWholeDbSeatImprovement(baseline, candidate);
}

/**
 * Classify a confirmed result as physical (moves subwoofers and/or seating)
 * or electronic. Used to apply the physical-significance filter only to
 * candidates that actually move something.
 */
export function isPhysicalCandidate(result) {
  if (!result) return false;
  if (result.candidateKind === "current" || result.candidateId === "current") return false;
  if (result.isPositionCandidate) return true;
  if (result.candidateKind === "seating") return true;
  if (result.seatingOffsetMm != null) return true;
  // Coordinated candidates move both; they are bound as position candidates
  // with a design context, or carry a coordinated origin.
  if (result.candidateOrigin === "combined-calibration-seating") return true;
  if (result.candidateOrigin === "coordinated") return true;
  return false;
}

/**
 * Filter the physical candidate pool for canonical selection. A protected
 * whole-dB seating improvement can qualify without changing a group grade.
 * Electronic candidates pass through untouched.
 */
export function filterPhysicalForSignificance(candidates, baseline) {
  if (!Array.isArray(candidates)) return [];
  if (!baseline) return candidates;
  return candidates.filter((r) => {
    if (!isPhysicalCandidate(r)) return true;
    return isPhysicalRecommendationAcceptable(baseline, r);
  });
}
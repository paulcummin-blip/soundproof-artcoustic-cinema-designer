import { validateConfirmedCandidate, validatePublishedBaseline, effectiveConfigurationKey, validateCandidateForRun, canonicalLevel } from "./confirmedCandidateValidity.js";
import { isMaterialImprovement } from "./materialityGate.js";
import { isPhysicalMaterialImprovement, isPhysicalCandidate } from "./physicalMaterialityGate.js";
import { rankRecommendations } from "./recommendationRanker.js";
import { extractAuthoritativeMetrics, detectMutedSubs } from "../best-layout/authoritativeFinalistSelection.js";
import { classifyVerifiedTradeOff } from "./tradeOffClassifier.js";
import { countFailingSeats, hasHardSafetyRegression } from "./zeroFailOptimiser.js";
import { evaluateProtectedSeatSafety } from "./protectedSeatSafetyAuthority.js";
import { assessCalculatedImprovement, orderCalculatedImprovements } from "./calculatedImprovementOptions.js";
import { describeSeatingAlternative } from "./seatingAlternatives.js";

/** The conclusion when the current design itself could not be validated. */
export const CURRENT_BASELINE_UNVALIDATED =
  "Evaluation incomplete — the current baseline could not be validated.";

export function selectConfirmedRecommendations(results, snapshot, current) {
  // The applicable seat set comes from the per-seat metric (P20). P19 is an
  // aggregate RSP result and can never define the seat set.
  const context = snapshot.validationContext || {
    seats: current?.perSeatP20?.map(s=>({id:s.seatId,isPrimary:s.isPrimary})),
  };
  // The baseline is the PUBLISHED Current result, read by the published-baseline
  // rules. It is never required to be rediscovered as an optimiser candidate in
  // order to be compared against: a published Current whose fingerprint matches
  // the live design IS the comparison baseline.
  const baselineCheck = validatePublishedBaseline(current, context);
  const evaluations = [];
  const eligible = [];
  const tradeOffs = [];
  const calculatedImprovements = [];
  // ADI Stage D — validated, output-safe, Primary-safe seating movements that are
  // better than today. Kept beside the recommendation, never applied.
  const seatingCandidates = [];
  const baseline = baselineCheck.result;
  const candidates = (results || []).filter(r => r && r.candidateKind !== "current" && r.candidateId !== "current");
  const baselineValidation = {
    candidateId: "current",
    valid: baselineCheck.valid,
    issues: baselineCheck.issues,
    message: baselineCheck.valid ? null : CURRENT_BASELINE_UNVALIDATED,
  };
  // A failed baseline NEVER discards the run: the failure is recorded, and every
  // candidate the run already evaluated is still recorded with its own issues.
  if (!baselineCheck.valid) {
    evaluations.push({candidateId:"current",status:"invalid",issues:baselineCheck.issues});
  }
  for (const source of candidates) {
    // CANDIDATE VALIDATION vs RUN COMPLETION: a NON_ASSESSABLE candidate
    // (P18 F3 at/above the room transition → no valid P19/P20 band) is a
    // terminal candidate rejection, not missing evidence. It is recorded
    // with its reason and excluded from ranking — it never makes the run
    // incomplete and never fabricates P19/P20.
    const check = validateCandidateForRun(source, context);
    if (check.nonAssessable) {
      evaluations.push({
        candidateId: source.candidateId,
        status: "non-assessable",
        assessable: false,
        reason: check.reason,
        achievedP18Hz: check.achievedP18Hz,
        transitionHz: check.transitionHz,
        // P14 operating-point rejection evidence (null for a band rejection).
        p14AchievedDb: check.p14AchievedDb ?? null,
        p14TargetDb: check.p14TargetDb ?? null,
        p14NotAchievedReason: check.p14NotAchievedReason ?? null,
      });
      continue;
    }
    if (!check.valid) { evaluations.push({candidateId:source.candidateId,status:"invalid",issues:check.issues}); continue; }
    const result = check.result;
    // A candidate is only ever COMPARED against a validated baseline. When the
    // baseline failed, the candidate is retained as evaluated evidence that
    // could not be compared — never silently dropped.
    if (!baselineCheck.valid) {
      evaluations.push({candidateId:result.candidateId,status:"baseline-unvalidated",
        issues:["Current baseline could not be validated — no comparison was possible"]});
      continue;
    }
    if (snapshot.effectiveConfiguration && result.configurationKey === snapshot.effectiveConfiguration) {
      evaluations.push({candidateId:result.candidateId,status:"unchanged"}); continue;
    }
    const hardSafety = hasHardSafetyRegression(extractAuthoritativeMetrics(result),extractAuthoritativeMetrics(baseline));
    const muted = detectMutedSubs((result.appliedTuning || []).map(t=>({id:t.sourceId,tuning:t})));
    const outputPass = result.requestedP14Pass === true &&
      result.operatingOutputDb >= result.p14TargetDb - 1e-7 &&
      result.p14AchievedDb >= result.p14TargetDb - 1e-7;
    if (!outputPass || hardSafety.regressed || muted.mutedCount) {
      evaluations.push({candidateId:result.candidateId,status:"safety-rejected",outputPass,level:hardSafety,muted});
      continue;
    }
    // The two additional placement slots must not buy consistency by losing
    // an existing secondary-seat grade or materially worsening LF extension.
    // This only limits the extra finalists; legacy candidates and the shared
    // RP22, materiality and output authorities remain unchanged.
    if (result.seatInformedPromotion) {
      const before = new Map(baseline.perSeatP20.map(row => [String(row.seatId), row]));
      const secondaryGradeLoss = result.perSeatP20.some(row => !row.isPrimary
        && canonicalLevel(row.level) < canonicalLevel(before.get(String(row.seatId))?.level));
      const extensionWorse = Number.isFinite(baseline.achievedP18Hz)
        && Math.floor(result.achievedP18Hz) > Math.floor(baseline.achievedP18Hz);
      if (secondaryGradeLoss || extensionWorse) {
        evaluations.push({ candidateId: result.candidateId, status: "safety-rejected",
          reason: "Additional placement finalist must preserve secondary-seat grades and LF extension",
          secondaryGradeLoss, extensionWorse });
        continue;
      }
    }
    // ── PROTECTED PRIMARY-SEAT SAFETY (the ONE shared authority) ──────────
    // A candidate that materially worsens any protected Primary seat is NOT
    // eligible to become the recommended winner, whatever else it improves. The
    // same authority Apply and the displayed safety summary consume decides
    // this, so winner eligibility, Apply eligibility and the "No protected seat
    // gets worse" wording can never disagree. An unsafe candidate is retained
    // as a TRADE-OFF (designer choice) when the product supports trade-offs —
    // never as a safe recommendation.
    const protectedSafety = evaluateProtectedSeatSafety(result, baseline);
    const protectedUnsafe = !protectedSafety.safe;
    // Zero-fail-first: fail-count reduction is a material improvement, not a
    // trade-off. Short-circuit before the trade-off classifier so candidates
    // that eliminate FAILs are always classified as material improvements.
    // BUT a candidate that regresses a protected Primary seat is never a safe
    // winner even when it eliminates a fail — it falls through to the trade-off
    // classification below instead of being force-promoted to eligible.
    const currentFails = countFailingSeats(baseline);
    const candidateFails = countFailingSeats(result);
    const isPhysical = isPhysicalCandidate(result);
    if (!protectedUnsafe && candidateFails < currentFails && !isPhysical) {
      const eliminated = currentFails - candidateFails;
      const reason = candidateFails === 0
        ? `All seats now pass P19 and P20 (eliminated ${eliminated} failing seat${eliminated > 1 ? 's' : ''})`
        : `Eliminated ${eliminated} failing seat${eliminated > 1 ? 's' : ''}`;
      evaluations.push({candidateId:result.candidateId,status:"material",materiality:{material:true,reason}});
      eligible.push(result);
      continue;
    }
    // Physical candidates (placement, seating, coordinated) use the stricter
    // physical materiality gate: a level change (or an L1→L1 ≥6 dB variation
    // gain) is required. Calibration-only candidates use the existing gate.
    const materiality = isPhysical
      ? isPhysicalMaterialImprovement(baseline, result)
      : isMaterialImprovement(baseline, result);
    // Check for verified trade-off regardless of materiality — a candidate
    // that materially improves one objective while materially worsening another
    // is a trade-off (designer choice), NOT a normal recommendation.
    const tradeOff = classifyVerifiedTradeOff(baseline, result);
    if (tradeOff.isTradeOff) {
      evaluations.push({candidateId:result.candidateId,status:"trade-off",tradeOff,protectedSafety});
      tradeOffs.push({ result, tradeOff, protectedSafety, candidateId: result.candidateId });
    } else if (protectedUnsafe) {
      // The candidate materially worsens a protected Primary seat but the
      // verified trade-off classifier did not claim it (e.g. it improves the
      // aggregate while dropping a primary seat's level). It is retained as a
      // protected-seat trade-off for the designer — never a safe winner.
      evaluations.push({candidateId:result.candidateId,status:"protected-seat-trade-off",protectedSafety});
      tradeOffs.push({ result, tradeOff: null, protectedSafety, candidateId: result.candidateId });
    } else if (materiality.material) {
      evaluations.push({candidateId:result.candidateId,status:"material",materiality});
      eligible.push(result);
      if (result.candidateKind === "seating") seatingCandidates.push({ result, status: "material" });
    } else {
      evaluations.push({candidateId:result.candidateId,status:"below-materiality",materiality});
      if (result.candidateKind === "seating") seatingCandidates.push({ result, status: "below-materiality" });
      // A validated, output-safe, protected-seat-safe candidate that is better
      // but below the recommendation bar is retained as a CALCULATED IMPROVEMENT
      // option for the designer: information only, never applied or recommended.
      const option = assessCalculatedImprovement(baseline, result);
      if (option) calculatedImprovements.push(option);
    }
  }
  // ── Limit trade-offs to at most 1: the best primary-priority alternative ──
  // Do not flood the UI with every Pareto alternative. One representative
  // verified trade-off is enough for the first implementation.
  const limitedTradeOffs = tradeOffs.length > 1 ? tradeOffs.slice(0, 1) : tradeOffs;
  // The established presentation ordering runs once, here. Presentation and
  // Apply consume this exact confirmed collection; neither selects another winner.
  const seed = {currentResult:baseline,confirmedResults:eligible,winner:null};
  const recommendations = rankRecommendations(seed).map((r,i)=>({...r,isWinner:i===0}));
  const winner = recommendations[0]?.result || null;
  // RUN COMPLETENESS is separate from candidate validation. A NON_ASSESSABLE
  // candidate is a terminal rejection, not missing evidence — it never makes
  // the run incomplete. Only a genuinely INVALID candidate (missing evidence
  // the calculation should have produced) or an engine-level incomplete flag
  // makes the run incomplete.
  const incomplete = evaluations.some(e=>e.status==="invalid") || snapshot.evaluationIncomplete === true;
  const rejected = evaluations.some(e=>e.status==="safety-rejected");
  const below = evaluations.some(e=>e.status==="below-materiality");
  const nonAssessableCount = evaluations.filter(e=>e.status==="non-assessable").length;
  const hasTradeOffs = limitedTradeOffs.length > 0;
  const terminalOutcome = winner ? "material" : hasTradeOffs ? "trade-off" : incomplete ? "incomplete" : rejected ? "safety-rejected" : below ? "below-materiality" : "no-better-evaluated";
  const messages = {
    incomplete:"Evaluation incomplete — one or more options could not be validated.",
    "safety-rejected":"Evaluated improvements did not meet the required safety checks.",
    "below-materiality": calculatedImprovements.length
      ? "Calculated improvement options are available. None is recommended for application."
      : "Valid changes were below the material-improvement threshold.",
    "no-better-evaluated":"No better solution among the evaluated options.",
  };
  const baselineInvalid = baselineValidation.valid !== true;
  return {isCurrent:!winner && !hasTradeOffs,winner,recommendations,currentResult:baseline,
    confirmedResults:(results || []).filter(r=>evaluations.some(e=>e.candidateId===r.candidateId&&e.status!=="invalid"&&e.status!=="non-assessable")),
    evaluations,baselineValidation,validationFailed:baselineInvalid,
    nonAssessableCount,
    terminalOutcome,message:(winner||hasTradeOffs)?null:(baselineInvalid ? CURRENT_BASELINE_UNVALIDATED : messages[terminalOutcome]),
    materialityReason:recommendations[0]?.materialityReason || null,
    // The isolated delay winner only. A coordinated physical candidate and a
    // combined electronic candidate are NOT the isolated delay result: matching
    // them here let a physical alternative or a joint crossover change be
    // presented as evidence that an isolated delay search succeeded. The
    // isolated delay candidates carry a groupedDelay record; combined and
    // coordinated candidates do not.
    calibrationResult:eligible.find(r=>r?.candidateKind==="calibration" && r?.groupedDelay && !r?.isCoordinatedCandidate) || null,
    calibrationMaterial:{material:eligible.some(r=>r?.candidateKind==="calibration" && r?.groupedDelay && !r?.isCoordinatedCandidate)},
    tradeOffs: limitedTradeOffs,
    // Safe, better, not-recommended candidates (information only). Ordered
    // acoustically; empty when there is a winner to recommend.
    calculatedImprovements: winner ? [] : orderCalculatedImprovements(calculatedImprovements),
    // Seating alternatives, independent of the winner. The winner itself is
    // already the recommendation (with its own Apply), so it is not repeated.
    seatingAlternatives: orderCalculatedImprovements(
      seatingCandidates
        .filter(({ result }) => result.candidateId !== winner?.candidateId)
        .map(({ result, status }) => describeSeatingAlternative(baseline, result, status))
        .filter(Boolean),
    ),
  };
}
import { calculateDesignEqCurve, DESIGN_EQ_FIT_PROFILES } from "@/components/utils/designEqCalibration";
import { calculateHouseCurveEqCurve } from "@/components/utils/houseCurveFitter";
import { calculateAllSeatMetricsFromCorrected } from "@/components/utils/houseCurveFitterCore";
import { annotateCandidatePoolForHouseCurveRanking } from "@/components/utils/houseCurveCandidateRankingMetrics";
import { isPhysicallyCredibleBassCandidate } from "@/components/utils/bassCandidatePoolEligibility";
import { applyBassSmoothing } from "@/components/room/bass/bassGraphSmoothing";
import { buildCurveSignature, buildFilterBankSignature, buildCorrectionCurveSignature, stampPoolAuthority } from "@/components/room/bass/bassResultAuthority";
import { BASS_OPTIMISER_POOL_VERSION } from "@/components/room/bass/bassOptimiserWorkerProtocol";
import {
  buildCanonicalAbsoluteHouseCurveTarget,
  deriveProductionEqVerticalAnchor,
  resolveHouseCurveDomains,
} from "@/components/utils/houseCurveTargetAuthority";
import { identifyProtectedNullRegions, isProtectedSmoothedFrequency } from "@/components/utils/houseCurveFitProtection";
import { identifyVerifiedProtectedNullRegions } from "@/components/utils/cancellationNullAuthority";
import { findAggregatePeakBoostViolations, setCorrectabilityGate, clearCorrectabilityGate } from "@/components/utils/designEqPhysicsAuthority";
import { normaliseHouseCurveToP14Total, integrateRawResponseLevelDbC } from "@/components/utils/p14HouseCurveNormalisation";
import { assessP14Capability, P14_EQ_ASSESSMENT_RANGE_HZ, P14_SAFETY_MARGIN_DB } from "@/components/utils/p14CapabilityAuthority";
import { artcousticHouseCurveOffsetAt } from "@/components/utils/artcousticHouseCurve";
import { getCurrentSystemSourceOutput, prepareSystemSourceCapability, getSourceDomainBoostAllowance } from "@/components/utils/subwooferCapability";
import { salvagePartialBank, buildSalvageEqResult } from "@/components/utils/designEqPartialBankSalvage";
import { calculatePairedP14P18ProductionAuthority } from "@/components/utils/pairedP14P18ProductionAuthority";
import { buildPairedP14P18CandidateSummary } from "@/components/utils/pairedP14P18CandidateSummary";
import { predictRealisticPostCalibrationCorrection } from "@/components/utils/realisticPostCalibrationPrediction";
import { evaluateCanonicalBassAuthority } from "@/components/utils/canonicalBassAuthorityEvaluation";
import { isProtectedFrequency } from "@/components/utils/houseCurveFitProtection";
import { buildPracticalCalibrationTargetFromCapability } from "@/components/utils/practicalCalibrationTarget";
import { refineP19GlobalNormalisation } from "@/components/utils/p19BoundedRefinement";
import { getProductCurveFrequencyRange } from "@/components/models/speakers/registry";
import { assessP18AgainstRequiredExtension } from "@/components/utils/bassDesignPhilosophyAuthority";
import { assessP18Extension, p18ThresholdHzForLevel } from "@/components/utils/p18ExtensionAuthority";
import { resolveBassAssessmentBand } from "@/components/utils/bassAssessmentBandAuthority";
import {
  computeCorrectableP19Diagnostic,
  computeOfficialP20Assessment,
} from "@/components/utils/bassAuthoritativeAssessment";
import { chooseSharedSeatEq } from "@/components/utils/seatBalancedEqSelection";
import { prepareSourceDomainBoostAllowance } from "@/components/utils/subwooferCapability";
import { hasPrimarySeatRegression } from "@/components/room/bass/improveBassV2/materialityGate";
const FIT_PROFILES = [DESIGN_EQ_FIT_PROFILES.standard, DESIGN_EQ_FIT_PROFILES.accuracy];
// Canonical bass capability reserve — ONE shared 3 dB authority.
// All physical capability paths (scalar P14, position-aware maximum, product
// operating envelope, paired P14/P18, P18 capability curve, EQ boost allowance,
// global operating offset, optimiser feasibility) resolve through this single
// constant. No path may subtract a separate local margin on top of it.
const BASS_CAPABILITY_RESERVE_DB = P14_SAFETY_MARGIN_DB;
const PRODUCT_EXTENSION_REFERENCE_TOLERANCE_DB = 1.5;
// Operating-level authority tolerance: the final post-EQ curve must integrate
// to the selected operating output (e.g. 112 dBC) within this tolerance.
// This is a tight numerical simulation tolerance — NOT a multi-dB tolerance.
// It catches gross normalisation errors (e.g. 118.6 vs 112 = +6.6 dB error)
// while allowing for small numerical/clamping variations in the EQ process.
// The ideal house curve integration tolerance is 0.05 dB (diagnoseHouseCurveP14Integration);
// the actual post-EQ response has EQ clamping and modal variations, so 0.5 dB
// is the tight practical tolerance for the simulated calibrated response.
const OPERATING_OUTPUT_TOLERANCE_DB = 0.5;
const OPERATING_WINDOW_MAX_BOOST_DB = DESIGN_EQ_FIT_PROFILES.accuracy.maximumAggregateBoostDb;
const OPERATING_WINDOW_MAX_CUT_DB = DESIGN_EQ_FIT_PROFILES.accuracy.maximumCutDb;

/**
 * Apply the global calibration gain before PEQ, as a target-following
 * processor such as Dirac or ARC would. Attenuation is always safe. A
 * positive calibration gain is limited by the least available source-domain
 * headroom in the requested P14 operating band.
 */
function clampPositiveOperatingOffset(requestedOffsetDb, activeSubs, baseRequestedSystemOutputDb, requiredExtensionHz) {
  if (!Number.isFinite(requestedOffsetDb)) return 0;
  if (requestedOffsetDb <= 0) return requestedOffsetDb;
  if (!Number.isFinite(baseRequestedSystemOutputDb)) return 0;
  const bandFrequencies = [20, 25, 31.5, 40, 50, 63, 80, 100, 120]
    .filter((frequency) => frequency >= requiredExtensionHz && frequency <= 120);
  const capabilityAt = prepareSystemSourceCapability(activeSubs);
  let maximumSafePositiveOffsetDb = Infinity;
  for (const frequency of bandFrequencies) {
    const rawCapabilityDb = capabilityAt(frequency);
    if (!Number.isFinite(rawCapabilityDb)) continue;
    // Apply the canonical 3 dB reserve ONCE: the operating level must not
    // rise into the protected reserve. safeCapability = raw − reserve.
    const safeCapabilityDb = rawCapabilityDb - BASS_CAPABILITY_RESERVE_DB;
    maximumSafePositiveOffsetDb = Math.min(
      maximumSafePositiveOffsetDb,
      safeCapabilityDb - baseRequestedSystemOutputDb,
    );
  }
  if (!Number.isFinite(maximumSafePositiveOffsetDb) || maximumSafePositiveOffsetDb <= 0) return 0;
  return Math.min(requestedOffsetDb, maximumSafePositiveOffsetDb);
}

function interpolateCorrection(curve, frequency) {
  if (!Array.isArray(curve) || !curve.length) return 0;
  if (frequency <= curve[0].frequency) return curve[0].spl;
  if (frequency >= curve.at(-1).frequency) return curve.at(-1).spl;
  const upperIndex = curve.findIndex((point) => point.frequency >= frequency);
  const low = curve[upperIndex - 1];
  const high = curve[upperIndex];
  const ratio = (frequency - low.frequency) / (high.frequency - low.frequency);
  return low.spl + (high.spl - low.spl) * ratio;
}

export function deriveCorrectionWindowOperatingOffsetDb({
  rawCurve = [], targetCurve = [], assessmentStartHz = 20, assessmentEndHz = 200,
  protectedNullRegions = [], maximumAggregateBoostDb = OPERATING_WINDOW_MAX_BOOST_DB,
  maximumCutDb = OPERATING_WINDOW_MAX_CUT_DB, assessmentSmoothing = "third",
} = {}) {
  // RP22 P19/P20 grading is always one-third-octave smoothed, but this helper
  // also places the physical operating curve before PEQ. In that use, assess
  // the unsmoothed correction band so a useful room-created dip is not pulled
  // down simply because neighbouring peaks dominate a fractional-octave average.
  const assessmentCurve = assessmentSmoothing === "none"
    ? (Array.isArray(rawCurve) ? rawCurve : []).map((point) => ({ ...point }))
    : applyBassSmoothing(rawCurve, assessmentSmoothing);
  const correctablePoints = assessmentCurve
    .filter((point) => Number.isFinite(point?.frequency) && Number.isFinite(point?.spl)
      && point.frequency >= assessmentStartHz && point.frequency <= assessmentEndHz
      && !isProtectedSmoothedFrequency(point.frequency, protectedNullRegions))
    .map((point) => ({
      frequency: point.frequency,
      residualDb: point.spl - interpolateCorrection(targetCurve, point.frequency),
    }))
    .filter((point) => Number.isFinite(point.residualDb));
  if (!correctablePoints.length) {
    return {
      requestedOffsetDb: 0,
      selectionMode: "no-correctable-points",
      feasible: false,
      pointCount: 0,
      minimumResidualDb: null,
      maximumResidualDb: null,
      meanResidualDb: null,
      lowerOffsetBoundDb: null,
      upperOffsetBoundDb: null,
      assessmentStartHz,
      assessmentEndHz,
      assessmentSmoothing,
    };
  }
  const residuals = correctablePoints.map((point) => point.residualDb);
  const minimumResidualDb = Math.min(...residuals);
  const maximumResidualDb = Math.max(...residuals);
  const meanResidualDb = residuals.reduce((sum, residual) => sum + residual, 0) / residuals.length;
  const lowerOffsetBoundDb = -Math.max(0, maximumAggregateBoostDb) - minimumResidualDb;
  const upperOffsetBoundDb = Math.max(0, maximumCutDb) - maximumResidualDb;
  const meanAlignedOffsetDb = -meanResidualDb;
  const feasible = lowerOffsetBoundDb <= upperOffsetBoundDb;
  const balancedInfeasibleOffsetDb = (lowerOffsetBoundDb + upperOffsetBoundDb) / 2;
  // ── Cut-preferred operating-level optimisation ──
  // An experienced cinema calibrator (Trinnov / Dirac) raises the master volume
  // until the largest peak reaches the maximum cut limit, then cuts peaks
  // rather than boosting dips. Cuts are inexpensive; boost consumes capability.
  // The highest practical operating level is the most positive offset that
  // keeps the response inside the correction window. In the feasible case this
  // is the upper bound (peak at max cut, dips need less boost). In the
  // infeasible case the response span exceeds the window; we still prefer the
  // highest level (max of the two bounds), accepting that the peak may exceed
  // max cut rather than asking for boost beyond the +6 dB limit. This
  // minimises expensive EQ (boost) while accepting additional inexpensive cut.
  const requestedOffsetDb = Math.max(lowerOffsetBoundDb, upperOffsetBoundDb);
  return {
    requestedOffsetDb,
    selectionMode: feasible ? "cut-preferred-within-correction-window" : "cut-preferred-above-correction-window",
    feasible,
    pointCount: correctablePoints.length,
    minimumResidualDb,
    maximumResidualDb,
    meanResidualDb,
    lowerOffsetBoundDb,
    upperOffsetBoundDb,
    balancedInfeasibleOffsetDb,
    irreducibleShortfallDb: feasible ? 0 : Math.max(0, lowerOffsetBoundDb - requestedOffsetDb),
    irreducibleExcessDb: feasible ? 0 : Math.max(0, requestedOffsetDb - upperOffsetBoundDb),
    maximumAggregateBoostDb,
    maximumCutDb,
    assessmentStartHz,
    assessmentEndHz,
    assessmentSmoothing,
  };
}

function applyBankToSeats(seats, correction) {
  return (Array.isArray(seats) ? seats : []).filter((seat) => seat?.seatId !== "rsp" && Array.isArray(seat?.responseData))
    .map((seat) => ({
      seatId: seat.seatId,
      isPrimary: !!seat.isPrimary,
      responseData: seat.responseData.map((point) => ({
        frequency: point.frequency,
        spl: point.spl + interpolateCorrection(correction, point.frequency),
      })),
    }));
}

function applyMaximumSplSafetyMargin(curve) {
  // Apply the canonical 3 dB capability reserve ONCE to the raw room response.
  // The raw curve is the un-reserved position-aware room transfer; this
  // produces the safe in-room maximum. No downstream consumer may subtract
  // another margin — the reserve is already applied here.
  return (Array.isArray(curve) ? curve : []).map((point) => ({
    ...point,
    spl: Number.isFinite(point?.spl) ? point.spl - BASS_CAPABILITY_RESERVE_DB : point?.spl,
  }));
}

function buildMaximumSplCurveAfterEq(maximumBeforeEq) {
  // Product capability combined with the room transfer is a fixed, frequency-
  // dependent ceiling. Positive EQ may spend the local margin between the
  // operating response and this ceiling, but it must not lower every other
  // frequency by the largest boost in the bank. Cuts reduce the requested
  // operating response; the capability envelope itself does not move.
  return {
    globalEqTrimDb: 0,
    curve: (Array.isArray(maximumBeforeEq) ? maximumBeforeEq : []).map((point) => ({
      ...point,
    })),
  };
}

function capCurveToEnvelope(requestedCurve, maximumCurve) {
  if (!Array.isArray(maximumCurve) || !maximumCurve.length) {
    return (Array.isArray(requestedCurve) ? requestedCurve : []).map((point) => ({ ...point }));
  }
  return (Array.isArray(requestedCurve) ? requestedCurve : []).map((point) => {
    const maximumSpl = interpolateCorrection(maximumCurve, point.frequency);
    const requestedSpl = Number(point?.spl);
    if (!Number.isFinite(requestedSpl) || !Number.isFinite(maximumSpl)) return { ...point };
    return {
      ...point,
      spl: Math.min(requestedSpl, maximumSpl),
      requestedSpl,
      maximumSpl,
      capabilityLimited: requestedSpl > maximumSpl + 0.05,
    };
  });
}

export function buildProductOperatingEnvelope({
  frequencyGrid = [], targetCurve = [], activeSubs = [], combinedEqCurve = [],
  selectedOperatingOutputDb = null, targetBasis = "minimum",
} = {}) {
  if (!Array.isArray(frequencyGrid) || !frequencyGrid.length || !activeSubs.length
    || !Number.isFinite(Number(selectedOperatingOutputDb))) {
    return { curve: [], p14CapabilityDb: null, operatingMarginDb: null, operatingHeadroomDb: null, p14ShortfallDb: null, referenceCapabilityDb: null, extensionBandEndHz: null };
  }
  const productP14 = assessP14Capability({
    activeSubs,
    combinedEqCurve: (combinedEqCurve || []).map((point) => ({
      frequency: point.frequency,
      spl: Math.max(0, Number(point?.spl) || 0),
    })),
    targetBasis,
  });
  const p14CapabilityDb = Number(productP14?.p14CapabilityDb ?? productP14?.value);
  // Keep the signed operating margin. Clamping an impossible P14 request to
  // zero headroom would make the response look merely "at the limit" instead
  // of exposing the actual output shortfall.
  const operatingMarginDb = Number.isFinite(p14CapabilityDb)
    ? p14CapabilityDb - Number(selectedOperatingOutputDb)
    : 0;
  const operatingHeadroomDb = Math.max(0, operatingMarginDb);
  const p14ShortfallDb = Math.max(0, -operatingMarginDb);
  const capabilityAt = prepareSystemSourceCapability(activeSubs);
  const capabilities = frequencyGrid.map((frequency) => ({
    frequency: Number(frequency),
    capabilityDb: capabilityAt(Number(frequency)),
  })).filter((point) => Number.isFinite(point.frequency) && Number.isFinite(point.capabilityDb));
  const referencePoints = capabilities.filter((point) => point.frequency >= 30 && point.frequency <= 120);
  const referenceCapabilityDb = referencePoints.length
    ? Math.max(...referencePoints.map((point) => point.capabilityDb))
    : null;
  if (!Number.isFinite(referenceCapabilityDb)) {
    return { curve: [], p14CapabilityDb, operatingMarginDb, operatingHeadroomDb, p14ShortfallDb, referenceCapabilityDb: null, extensionBandEndHz: null };
  }
  const extensionThresholdDb = referenceCapabilityDb - PRODUCT_EXTENSION_REFERENCE_TOLERANCE_DB;
  const extensionEntryIndex = capabilities.findIndex((point) => point.capabilityDb >= extensionThresholdDb);
  const extensionEntry = extensionEntryIndex >= 0 ? capabilities[extensionEntryIndex] : null;
  const extensionPrevious = extensionEntryIndex > 0 ? capabilities[extensionEntryIndex - 1] : null;
  const extensionBandEndHz = extensionEntry && extensionPrevious
    ? extensionPrevious.frequency + (extensionEntry.frequency - extensionPrevious.frequency)
      * Math.max(0, Math.min(1,
        (extensionThresholdDb - extensionPrevious.capabilityDb)
          / Math.max(1e-9, extensionEntry.capabilityDb - extensionPrevious.capabilityDb),
      ))
    : extensionEntry?.frequency ?? capabilities.at(-1)?.frequency ?? null;
  const curve = capabilities.map((point) => {
    const targetSpl = interpolateCorrection(targetCurve, point.frequency);
    const productRelativeCapabilityDb = point.capabilityDb - referenceCapabilityDb;
    // operatingMarginDb already contains the 3 dB reserve (p14CapabilityDb
    // is safe capability = raw − BASS_CAPABILITY_RESERVE_DB). Do NOT subtract
    // another margin here — that was the 5 dB double-application defect.
    const relativeProductLimitDb = productRelativeCapabilityDb
      + operatingMarginDb;
    return {
      frequency: point.frequency,
      spl: Number.isFinite(targetSpl) ? targetSpl + relativeProductLimitDb : point.capabilityDb,
      productCapabilityDb: point.capabilityDb,
      productRelativeCapabilityDb,
      relativeProductLimitDb,
      extensionEnvelopeApplies: point.frequency <= extensionBandEndHz,
      extensionBandEndHz,
    };
  });
  return {
    curve,
    p14CapabilityDb,
    rawP14CapabilityDb: productP14?.rawCapabilityDb ?? null,
    capabilityReserveDb: BASS_CAPABILITY_RESERVE_DB,
    operatingMarginDb,
    operatingHeadroomDb,
    p14ShortfallDb,
    referenceCapabilityDb,
    extensionBandEndHz,
    authority: "power-summed-product-extension-envelope-at-selected-p14",
  };
}

function capCurveToProductOperatingEnvelope(requestedCurve, productEnvelope) {
  if (!Array.isArray(productEnvelope) || !productEnvelope.length) {
    return (Array.isArray(requestedCurve) ? requestedCurve : []).map((point) => ({ ...point }));
  }
  const extensionBandEndHz = Number(productEnvelope.find((point) => Number.isFinite(point?.extensionBandEndHz))?.extensionBandEndHz);
  return (Array.isArray(requestedCurve) ? requestedCurve : []).map((point) => {
    // The product-only envelope governs broad LF extension. It must not erase
    // ordinary room peaks in the correction band; those remain present and
    // must be reduced by the real EQ bank.
    if (!Number.isFinite(point?.frequency)
      || !Number.isFinite(extensionBandEndHz)
      || point.frequency > extensionBandEndHz) return { ...point };
    const productLimitSpl = interpolateCorrection(productEnvelope, point.frequency);
    if (!Number.isFinite(productLimitSpl) || !Number.isFinite(point?.spl)) return { ...point };
    return {
      ...point,
      requestedSpl: Number.isFinite(point.requestedSpl) ? point.requestedSpl : point.spl,
      productOperatingLimitSpl: productLimitSpl,
      spl: Math.min(point.spl, productLimitSpl),
      capabilityLimited: point.capabilityLimited === true || point.spl > productLimitSpl + 0.05,
    };
  });
}

// Build the common RSP product-limit attenuation curve.
// attenuationDb(f) = max(0, rspBeforeProductEnvelope(f) - rspAfterProductEnvelope(f))
// This is the ACTUAL dB the authoritative RSP lost to the product operating
// envelope at each frequency. It is a source-side, frequency-dependent
// limitation that must be mapped consistently to every receiver.
export function buildProductLimitAttenuationCurve(rspBeforeProductEnvelope, rspFinalAfterProductEnvelope) {
  if (!Array.isArray(rspBeforeProductEnvelope) || !Array.isArray(rspFinalAfterProductEnvelope)) return [];
  const afterByFrequency = new Map();
  for (const point of rspFinalAfterProductEnvelope) {
    if (point?.frequency && Number.isFinite(Number(point?.spl))) {
      afterByFrequency.set(Number(point.frequency), Number(point.spl));
    }
  }
  return rspBeforeProductEnvelope
    .filter((point) => point?.frequency && Number.isFinite(Number(point?.spl)))
    .map((point) => {
      const frequency = Number(point.frequency);
      const before = Number(point.spl);
      const after = afterByFrequency.get(frequency);
      if (!Number.isFinite(after)) {
        return { frequency, attenuationDb: 0, rspBeforeProductLimit: before, rspAfterProductLimit: null };
      }
      return {
        frequency,
        attenuationDb: Math.max(0, before - after),
        rspBeforeProductLimit: before,
        rspAfterProductLimit: after,
      };
    });
}

// Interpolate the attenuation dB at an arbitrary frequency. Returns 0 outside
// the RSP grid range — no limiting is imposed where the RSP has no data.
export function interpolateAttenuationDb(attenuationCurve, frequency) {
  if (!Array.isArray(attenuationCurve) || !attenuationCurve.length) return 0;
  if (frequency < attenuationCurve[0].frequency || frequency > attenuationCurve.at(-1).frequency) return 0;
  const upperIndex = attenuationCurve.findIndex((point) => point.frequency >= frequency);
  if (upperIndex <= 0) return attenuationCurve[0].attenuationDb || 0;
  const low = attenuationCurve[upperIndex - 1];
  const high = attenuationCurve[upperIndex];
  const span = high.frequency - low.frequency;
  if (span <= 0) return low.attenuationDb || 0;
  const fraction = (frequency - low.frequency) / span;
  return (low.attenuationDb || 0) + fraction * ((high.attenuationDb || 0) - (low.attenuationDb || 0));
}

// Apply the common RSP product-limit attenuation to a seat curve.
// seatFinal(f) = seatCapabilityClampedSpl(f) - attenuationDb(f)
// This NEVER increases SPL (attenuation >= 0) and NEVER boosts. It preserves
// each seat's received-domain room-transfer differences while mapping the
// same source-side limitation consistently.
export function applyProductLimitAttenuation(curve, attenuationCurve) {
  if (!Array.isArray(attenuationCurve) || !attenuationCurve.length) {
    return (Array.isArray(curve) ? curve : []).map((point) => ({ ...point }));
  }
  return (Array.isArray(curve) ? curve : []).map((point) => {
    if (!point?.frequency || !Number.isFinite(Number(point?.spl))) return { ...point };
    const attenuationDb = interpolateAttenuationDb(attenuationCurve, Number(point.frequency));
    if (!Number.isFinite(attenuationDb) || attenuationDb <= 0) return { ...point };
    return {
      ...point,
      spl: Number(point.spl) - attenuationDb,
      productLimitAttenuationDb: attenuationDb,
    };
  });
}

function findAchievedProtectedNullBoostViolations(beforeCurve, afterCurve, protectedNullRegions) {
  return (Array.isArray(afterCurve) ? afterCurve : []).map((point) => {
    const region = (Array.isArray(protectedNullRegions) ? protectedNullRegions : [])
      .find((candidate) => point.frequency >= candidate.startHz && point.frequency <= candidate.endHz);
    if (!region) return null;
    const beforeSpl = interpolateCorrection(beforeCurve, point.frequency);
    const finalSpl = Number(point?.spl);
    const aggregateCorrectionDb = finalSpl - beforeSpl;
    return {
      authorityType: "protected-null-boost",
      frequencyHz: point.frequency,
      beforeSpl,
      finalSpl,
      aggregateCorrectionDb,
      protectedRegionStartHz: region.startHz,
      protectedRegionEndHz: region.endHz,
    };
  }).filter((point) => point && Number.isFinite(point.aggregateCorrectionDb)
    && point.aggregateCorrectionDb > 0.05);
}

function capabilityLimitedRegions(curve) {
  const points = (Array.isArray(curve) ? curve : []).filter((point) => point.capabilityLimited);
  if (!points.length) return [];
  const regions = [];
  let current = [];
  const close = () => {
    if (!current.length) return;
    const worst = current.reduce((result, point) => {
      const effectiveMaximumSpl = Math.min(
        Number.isFinite(point.maximumSpl) ? point.maximumSpl : Infinity,
        Number.isFinite(point.productOperatingLimitSpl) ? point.productOperatingLimitSpl : Infinity,
      );
      const shortfallDb = point.requestedSpl - effectiveMaximumSpl;
      return !result || shortfallDb > result.shortfallDb
        ? { frequencyHz: point.frequency, shortfallDb }
        : result;
    }, null);
    regions.push({
      startHz: current[0].frequency,
      endHz: current.at(-1).frequency,
      worstFrequencyHz: worst?.frequencyHz ?? null,
      maximumShortfallDb: worst?.shortfallDb ?? null,
    });
    current = [];
  };
  (Array.isArray(curve) ? curve : []).forEach((point) => {
    if (point.capabilityLimited) current.push(point);
    else close();
  });
  close();
  return regions;
}

function bankLimits(eq) {
  const limits = eq.designEqFitProfile === "house_curve" ? eq.bankLimits : eq.bankDiagnostics?.selectedBankLimits;
  return {
    maxAggregateBoostDb: limits?.maxAggregateBoostDb ?? null,
    maxAggregateBoostHz: limits?.maxAggregateBoostHz ?? null,
    maxAggregateCutDb: limits?.maxAggregateCutDb ?? null,
    maxAggregateCutHz: limits?.maxAggregateCutHz ?? null,
    boostLimitOk: limits?.boostLimitOk ?? null,
    cutLimitOk: limits?.cutLimitOk ?? null,
    sourceDomainHeadroomOk: limits?.sourceDomainHeadroomOk ?? null,
    allOk: limits?.allOk ?? eq.bankValidationPassed ?? null,
  };
}

function buildOperatingOutputDiagnostics(activeSubs, usableLfHz, selectedOperatingOutputDb, correctionStartHz, correctionEndHz) {
  const authority = "selected-p14-target";
  if (!Array.isArray(activeSubs) || !activeSubs.length || !Number.isFinite(selectedOperatingOutputDb)) {
    return {
      selectedOperatingOutputDb: Number.isFinite(selectedOperatingOutputDb) ? selectedOperatingOutputDb : null,
      productCapabilityAuthoritySource: authority,
      maximumAllowedBoostByFrequency: [],
      firstBindingConstraint: null,
    };
  }
  const bandFrequencies = [20, 25, 31.5, 40, 50, 63, 80, 100, 120, 141.68, 150, 200]
    .filter((f) => f >= (correctionStartHz || 20) && f <= (correctionEndHz || 200));
  const maximumAllowedBoostByFrequency = bandFrequencies.map((frequency) => {
    const allowance = getSourceDomainBoostAllowance({
      frequency,
      requestedBoostDb: 6,
      activeSubs,
      usableLfHz,
      maxBoostDb: 6,
      requestedSystemOutputDb: selectedOperatingOutputDb,
    });
    return {
      frequency,
      allowedBoostDb: Number.isFinite(allowance.allowedBoostDb) ? allowance.allowedBoostDb : 6,
      systemCapabilityDb: allowance.systemCapabilityDb ?? null,
      availableHeadroomDb: allowance.availableHeadroomDb ?? null,
    };
  });
  const firstBinding = maximumAllowedBoostByFrequency.find((point) =>
    Number.isFinite(point.allowedBoostDb) && point.allowedBoostDb < 6 - 0.05
  );
  return {
    selectedOperatingOutputDb,
    productCapabilityAuthoritySource: authority,
    maximumAllowedBoostByFrequency,
    firstBindingConstraint: firstBinding
      ? { frequency: firstBinding.frequency, allowedBoostDb: firstBinding.allowedBoostDb, constraintType: "product-headroom" }
      : null,
  };
}

function buildCanonicalCandidate({
  rawCurve, maximumSplCurveBeforeEq, levelNormalisedRawCurve, operatingLevelOffsetDb,
  perSeatRawCurves, perSeatMaximumSplCurves, eq, domains, targetCurve, targetShape,
  verticalOffsetDb, protectedNullRegions, baseRequestedSystemOutputDb,
  operatingSystemOutputDb, requestedOperatingLevelOffsetDb, selectedOperatingOutputDb,
  operatingOutputDiagnostics, pairedAuthorityInputs, activeSubs, p14TargetBasis, usableLfHz,
  practicalCalibrationTarget, p18RequiredExtensionHz, p18TargetBasis, seatBalanceMemo,
}) {
  const requestedPreEqCurve = (levelNormalisedRawCurve || []).map((point) => ({ ...point }));
  // The realistic post-calibration predictor works from the Product + room
  // maximum capability M(f), not directly from the level-normalised room
  // response. A global operating-level trim is derived from M(f) vs target
  // (1/3-octave smoothed, median, excluding protected nulls), creating an
  // operating response O(f) = M(f) + globalTrimDb. The EQ correction is then
  // computed from the residual error = target - O(f). This models a real
  // calibrator who first sets the master volume, then EQs the response shape.
  // DEFECT 1 FIX: The predictor must optimize against the SAME canonical
  // practical target that P19 subsequently grades against. Previously the
  // predictor received the ideal house target H(f) while P19 graded against
  // the practical calibration target T(f), creating an ~8 dB mismatch.
  // Now both paths use practicalCalibrationTarget (T(f) with P18 LF overlay).
  // The ideal targetCurve H(f) remains the authority for P18 extension and
  // physical capability checks (buildProductOperatingEnvelope, etc.).
  const predictorTargetCurve = (Array.isArray(practicalCalibrationTarget) && practicalCalibrationTarget.length)
    ? practicalCalibrationTarget
    : targetCurve;
  const maximumAfterEq = buildMaximumSplCurveAfterEq(maximumSplCurveBeforeEq);

  // ── Product curve min Hz (for P18 assessment) ──
  const productCurveMinHzValues = (activeSubs || [])
    .map((sub) => getProductCurveFrequencyRange(sub?.modelKey ?? sub?.model)?.minHz)
    .filter(Number.isFinite);
  const refinementProductCurveMinHz = productCurveMinHzValues.length ? Math.max(...productCurveMinHzValues) : null;

  // ── Shared candidate evaluator ──
  // ONE evaluator used for BOTH Pass-1 and all refinement candidates.
  // It varies only globalTrimDb and calls the SAME production helpers for
  // correction, product envelope, post-EQ clamp, P14, P18, P19, P20, and
  // primary-seat safety. No duplicated maths — see p19BoundedRefinement.js.
  const selectedP18Basis = p18TargetBasis || p14TargetBasis;
  // The calibration design frequency follows the selected P14 target; the
  // separate P18 assessment must always use the selected P18 basis L1 floor.
  const resolvedP18RequiredExtensionHz = p18ThresholdHzForLevel(selectedP18Basis, 1);

  // Position-aware P14/P18 capability is independent of candidate EQ: its
  // authority applies the fixed 3 dB reserve, with zero positive EQ cost.
  // Resolve it once per candidate pool evaluation; each refinement only
  // changes the correction receipt. This preserves the exact authority while
  // avoiding repeated product/transfer interpolation for every trim trial.
  const pairedCapability = calculatePairedP14P18ProductionAuthority(pairedAuthorityInputs || {});
  const evaluateCandidate = (globalTrimDbOverride, sharedPrediction = null) => {
    const realisticResult = sharedPrediction?.matchedEnvelope ? {
      globalTrimDb: globalTrimDbOverride,
      operatingPreEqCurve: maximumSplCurveBeforeEq.map(p=>({...p,spl:p.spl+globalTrimDbOverride})),
    } : predictRealisticPostCalibrationCorrection({
      maximumCapabilityCurve: maximumSplCurveBeforeEq,
      targetCurve: predictorTargetCurve,
      assessmentStartHz: domains.p19StartHz,
      assessmentEndHz: domains.p19EndHz,
      protectedNullRegions,
      activeSubs,
      usableLfHz,
      requestedSystemOutputDb: selectedOperatingOutputDb,
      ...((globalTrimDbOverride !== null && globalTrimDbOverride !== undefined && Number.isFinite(Number(globalTrimDbOverride)))
        ? { globalTrimDbOverride: Number(globalTrimDbOverride) } : {}),
    });
    const correctionCurve = sharedPrediction?.correctionCurve ?? realisticResult.correctionCurve;
    const globalTrimDb = realisticResult.globalTrimDb;
    const operatingPreEqCurve = realisticResult.operatingPreEqCurve;
    // The REAL pre-smoothing correction envelope. Carried (never rebuilt) so the
    // published correction trace can prove whether smoothing limited a
    // frequency, and so the smoothing counterfactual has the actual envelope.
    const rawCorrectionCurve = sharedPrediction?.rawCorrectionCurve ?? (Array.isArray(realisticResult.rawCorrectionCurve)
      ? realisticResult.rawCorrectionCurve : []);
    const achievedPre = operatingPreEqCurve.map((point) => ({ ...point }));

    // Build the product operating envelope from THIS candidate's correction
    const envelope = sharedPrediction?.matchedEnvelope ?? buildProductOperatingEnvelope({
      frequencyGrid: operatingPreEqCurve.map((point) => point.frequency),
      targetCurve,
      activeSubs,
      combinedEqCurve: correctionCurve,
      selectedOperatingOutputDb,
      targetBasis: p14TargetBasis,
    });

    // Build the post-EQ curve (clamped to capability + product envelope)
    const unconstrainedPost = operatingPreEqCurve.map((point) => ({
      frequency: point.frequency,
      spl: point.spl + interpolateCorrection(correctionCurve, point.frequency),
    }));
    const maxClamped = capCurveToEnvelope(unconstrainedPost, maximumSplCurveBeforeEq);
    const finalPost = capCurveToProductOperatingEnvelope(maxClamped, envelope.curve);

    // Build per-seat post-EQ curves (same logic as production)
    const candidatePerSeatMaxSplMap = new Map();
    for (const seat of (Array.isArray(perSeatMaximumSplCurves) ? perSeatMaximumSplCurves : [])) {
      if (seat?.seatId && seat.seatId !== "rsp" && Array.isArray(seat?.responseData)) {
        candidatePerSeatMaxSplMap.set(seat.seatId, seat.responseData);
      }
    }
    const requestedPerSeat = applyBankToSeats(perSeatMaximumSplCurves, correctionCurve)
      .map((seat) => ({
        ...seat,
        responseData: seat.responseData.map((point) => ({
          ...point,
          spl: Number.isFinite(point.spl) ? point.spl + globalTrimDb : point.spl,
        })),
      }));
    // Common RSP product-limit attenuation: the dB the authoritative RSP
    // actually lost to the product operating envelope at each frequency.
    // Applied identically to every real seat AFTER its own seat-specific
    // capability clamp. This maps a source-side frequency-dependent
    // limitation consistently to every receiver, preserving each seat's
    // received-domain room-transfer differences. The RSP path (finalPost)
    // is unchanged — it still uses the absolute product envelope clamp.
    const productLimitAttenuationCurve = buildProductLimitAttenuationCurve(maxClamped, finalPost);
    const candidatePerSeatCurves = requestedPerSeat.map((seat) => {
      const maxSpl = candidatePerSeatMaxSplMap.get(seat.seatId);
      const capabilityClamped = maxSpl
        ? capCurveToEnvelope(seat.responseData, maxSpl)
        : seat.responseData;
      return {
        ...seat,
        responseData: applyProductLimitAttenuation(capabilityClamped, productLimitAttenuationCurve),
      };
    });

    // P14 via the SAME paired authority used by production
    const pairedP14P18Authority = {
      ...pairedCapability,
      eqHeadroom: {
        ...pairedCapability.eqHeadroom,
        selectedCorrectionIdentity: buildCurveSignature(correctionCurve),
      },
    };
    const p14Pass = pairedP14P18Authority?.status === "PASS";
    const p14MarginDb = pairedP14P18Authority?.limitingResult?.marginDb ?? null;
    const p14AchievedDb = pairedP14P18Authority?.limitingResult?.worstCapabilityDb ?? null;
    const p14TargetDb = pairedP14P18Authority?.requested?.targetSplDb ?? selectedOperatingOutputDb;

    // P18 via the SAME authority used by production
    const p18Assessment = assessP18AgainstRequiredExtension({
      responseDomain: "p14-total-normalised",
      rspPostEqCurve: finalPost,
      canonicalTargetCurve: targetCurve,
      perSeatPostEqCurves: candidatePerSeatCurves,
      selectedP14TargetDb: selectedOperatingOutputDb,
      requiredExtensionHz: resolvedP18RequiredExtensionHz,
      p18CutoffDb: null,
      configuredUsableLfHz: usableLfHz,
      productCurveMinHz: refinementProductCurveMinHz,
      activeSubs,
    });
    const achievedP18Hz = p18Assessment?.achievedExtensionHz ?? null;
    const achievedP18Bounded = p18Assessment?.achievedExtensionBounded ?? false;
    const p18Passes = p18Assessment?.passes ?? false;
    const p18ExtensionResult = assessP18Extension(achievedP18Hz, selectedP18Basis);
    const achievedP18Level = p18ExtensionResult?.level ?? 0;

    // Assessment band with the REAL p14Pass
    const assessmentBand = resolveBassAssessmentBand({
      p14Pass,
      achievedP18Hz,
      transitionHz: domains.p19EndHz,
    });

    // P19 and P20 over the recalculated band
    let p19Db = null, p19Level = null, p19WorstFrequencyHz = null;
    let perSeatP19 = [];
    let p20Db = null, p20Level = null, p20Available = false;
    let perSeatP20 = [];
    if (assessmentBand.valid) {
      const p19 = computeCorrectableP19Diagnostic({
        rspPostEqCurve: finalPost,
        canonicalTargetCurve: predictorTargetCurve,
        assessmentStartHz: assessmentBand.lowerHz,
        assessmentEndHz: assessmentBand.upperHz,
        protectedNullRegions,
      });
      p19Db = p19?.variationDbRaw ?? null;
      p19Level = p19?.level ?? null;
      p19WorstFrequencyHz = p19?.worstFrequencyHz ?? null;

      // RP22 P19 is RSP-only: max|smoothedRspResponse(f) − T(f)| over the
      // assessment band. There is no per-seat P19 in RP22. The former
      // computeOfficialPerSeatP19Assessment produced seat-to-RSP deviations
      // (P20-style) mislabelled as P19 — it has been removed.
      // perSeatP19 remains an empty array; P19 per-seat grades, Primary/Secondary
      // /Project P19 aggregation, and P19 FAIL seats no longer exist.
      perSeatP19 = [];

      const p20 = computeOfficialP20Assessment({
        rspPostEqCurve: finalPost,
        perSeatPostEqCurves: candidatePerSeatCurves,
        assessmentStartHz: assessmentBand.lowerHz,
        assessmentEndHz: assessmentBand.upperHz,
      });
      p20Available = p20?.available ?? false;
      p20Db = p20?.worstSeat?.variationDbRaw ?? null;
      p20Level = p20?.worstSeat?.level ?? null;
      perSeatP20 = (p20?.perSeatResults || []).map((seat) => ({
        ...seat,
        isPrimary: !!(candidatePerSeatCurves.find((s) => s.seatId === seat.seatId)?.isPrimary),
      }));
    }

    // ── Operating-level authority ──
    // P14 capability proves the system CAN deliver the target. It does NOT
    // prove the simulated calibrated response IS operating at that level.
    // The final post-EQ curve must integrate to the selected operating output
    // (e.g. 112 dBC) within a tight tolerance. This is a separate hard gate
    // from P14 capability — both must pass. CAPABILITY PASS does NOT imply
    // OPERATING LEVEL PASS.
    //
    // P14 OUTPUT BAND IS DECOUPLED FROM P18 EXTENSION.
    // The P14 operating-output integration uses the established P14 LFE
    // assessment band (20–120 Hz, P14_EQ_ASSESSMENT_RANGE_HZ) — NOT the P18
    // required extension. The P18 requirement (e.g. 30 Hz for Yarm) is a
    // design requirement for low-frequency extension; it must never change
    // how the P14 operating output itself is integrated. These are separate
    // concepts: P14 = fixed LFE output band; P18 = achieved -3 dB extension.
    const operatingOutputBandHz = {
      lowerHz: P14_EQ_ASSESSMENT_RANGE_HZ.lowerHz,
      upperHz: P14_EQ_ASSESSMENT_RANGE_HZ.upperHz,
    };
    const finalOperatingOutputDb = integrateRawResponseLevelDbC({
      rawCurve: finalPost,
      lowerHz: operatingOutputBandHz.lowerHz,
      upperHz: operatingOutputBandHz.upperHz,
    });
    const operatingOutputErrorDb = (finalOperatingOutputDb !== null && Number.isFinite(selectedOperatingOutputDb))
      ? finalOperatingOutputDb - selectedOperatingOutputDb
      : null;
    const operatingOutputValid = operatingOutputErrorDb !== null
      && Math.abs(operatingOutputErrorDb) <= OPERATING_OUTPUT_TOLERANCE_DB;

    const maxBoostDb = Math.max(0, ...correctionCurve.map((p) => Number(p.spl) || 0));
    const maxCutDb = Math.min(0, ...correctionCurve.map((p) => Number(p.spl) || 0));
    const peakBoostViolations = findAggregatePeakBoostViolations(achievedPre, finalPost, targetCurve);
    const protectedNullViolations = findAchievedProtectedNullBoostViolations(achievedPre, finalPost, protectedNullRegions);
    const physicalAuthorityViolations = [...peakBoostViolations, ...protectedNullViolations];
    const physicalEqAuthorityPassed = physicalAuthorityViolations.length === 0;

    return {
      globalTrimDb, correctionCurve, operatingPreEqCurve, rawCorrectionCurve,
      achievedPreEqCurve: achievedPre, unconstrainedPostEqCurve: unconstrainedPost,
      finalPostEqCurve: finalPost, perSeatPostEqCurves: candidatePerSeatCurves,
      productOperatingEnvelope: envelope,
      productLimitAttenuationCurve,
      p14Pass, p14Status: pairedP14P18Authority?.status ?? null,
      p14AchievedDb, p14TargetDb, p14MarginDb, pairedP14P18Authority,
      achievedP18Hz, achievedP18Level, achievedP18Bounded, p18Passes,
      assessmentBand, p19Db, p19Level, p19WorstFrequencyHz, perSeatP19,
      p20Available, p20Db, p20Level, perSeatP20,
      maxBoostDb, maxCutDb, physicalEqAuthorityPassed, physicalAuthorityViolations,
      selectedOperatingOutputDb, finalOperatingOutputDb, operatingOutputErrorDb, operatingOutputValid,
      operatingOutputBandHz,
      primarySeatSafety: null,
    };
  };

  // ── Pass-1 evaluation (through the SAME evaluator) ──
  const pass1Evaluation = evaluateCandidate(null);
  pass1Evaluation.primarySeatSafety = { regressed: false };

  // ── Bounded P19 refinement (Pass 2) ──
  const refinementResult = refineP19GlobalNormalisation({
    evaluateCandidate: (trim) => {
      const evaluation = evaluateCandidate(trim);
      if (!evaluation) return null;
      evaluation.primarySeatSafety = hasPrimarySeatRegression(
        { perSeatP19: pass1Evaluation.perSeatP19, perSeatP20: pass1Evaluation.perSeatP20 },
        { perSeatP19: evaluation.perSeatP19, perSeatP20: evaluation.perSeatP20 },
      );
      return evaluation;
    },
    pass1GlobalTrimDb: pass1Evaluation.globalTrimDb,
    pass1Evaluation,
  });

  // ── Select final response ──
  let realisticCorrectionCurve = pass1Evaluation.correctionCurve;
  let realisticRawCorrectionCurve = pass1Evaluation.rawCorrectionCurve || [];
  let realisticGlobalTrimDb = pass1Evaluation.globalTrimDb;
  let realisticOperatingPreEqCurve = pass1Evaluation.operatingPreEqCurve;
  let achievedPreEqCurve = pass1Evaluation.achievedPreEqCurve;
  let unconstrainedPostEqCurve = pass1Evaluation.unconstrainedPostEqCurve;
  let productOperatingEnvelope = pass1Evaluation.productOperatingEnvelope;
  let productLimitAttenuationCurve = pass1Evaluation.productLimitAttenuationCurve || [];
  let finalPostEqCurve = pass1Evaluation.finalPostEqCurve;
  let perSeatPostEqCurves = pass1Evaluation.perSeatPostEqCurves;
  let p19BoundedRefinementDiagnostics = null;

  if (refinementResult?.refinementAttempted) {
    p19BoundedRefinementDiagnostics = {
      refinementAttempted: true,
      refinementImproved: refinementResult.refinementImproved,
      pass1P19Db: refinementResult.pass1P19Db,
      refinedP19Db: refinementResult.refinedP19Db,
      improvementDb: refinementResult.improvementDb,
      pass1GlobalTrimDb: refinementResult.pass1GlobalTrimDb,
      refinedGlobalTrimDb: refinementResult.refinedGlobalTrimDb,
      pass1P18Hz: refinementResult.pass1P18Hz,
      refinedP18Hz: refinementResult.refinedP18Hz,
      pass1P18Level: refinementResult.pass1P18Level,
      refinedP18Level: refinementResult.refinedP18Level,
      pass1P14Pass: refinementResult.pass1P14Pass,
      refinedP14Pass: refinementResult.refinedP14Pass,
      pass1P14MarginDb: refinementResult.pass1P14MarginDb,
      refinedP14MarginDb: refinementResult.refinedP14MarginDb,
      pass1P20Db: refinementResult.pass1P20Db,
      refinedP20Db: refinementResult.refinedP20Db,
      bindingConstraint: refinementResult.bindingConstraint,
      candidatesTested: refinementResult.candidatesTested,
      coarseRefinementTimeMs: refinementResult.coarseRefinementTimeMs,
      fineRefinementTimeMs: refinementResult.fineRefinementTimeMs,
      totalAddedLatencyMs: refinementResult.totalAddedLatencyMs,
      pass1AssessmentBand: refinementResult.pass1AssessmentBand,
      refinedAssessmentBand: refinementResult.refinedAssessmentBand,
      maxBoostDb: refinementResult.maxBoostDb,
      maxCutDb: refinementResult.maxCutDb,
      selectedOperatingOutputDb: refinementResult.selectedOperatingOutputDb,
      pass1FinalOperatingOutputDb: refinementResult.pass1FinalOperatingOutputDb,
      pass1OperatingOutputErrorDb: refinementResult.pass1OperatingOutputErrorDb,
      pass1OperatingOutputValid: refinementResult.pass1OperatingOutputValid,
      refinedFinalOperatingOutputDb: refinementResult.refinedFinalOperatingOutputDb,
      refinedOperatingOutputErrorDb: refinementResult.refinedOperatingOutputErrorDb,
      refinedOperatingOutputValid: refinementResult.refinedOperatingOutputValid,
    };
    if (refinementResult.refinementImproved && refinementResult.refinedEvaluation) {
      const refined = refinementResult.refinedEvaluation;
      realisticCorrectionCurve = refined.correctionCurve;
      realisticRawCorrectionCurve = refined.rawCorrectionCurve || [];
      realisticGlobalTrimDb = refined.globalTrimDb;
      realisticOperatingPreEqCurve = refined.operatingPreEqCurve;
      achievedPreEqCurve = refined.achievedPreEqCurve;
      unconstrainedPostEqCurve = refined.unconstrainedPostEqCurve;
      productOperatingEnvelope = refined.productOperatingEnvelope;
      productLimitAttenuationCurve = refined.productLimitAttenuationCurve || [];
      finalPostEqCurve = refined.finalPostEqCurve;
      perSeatPostEqCurves = refined.perSeatPostEqCurves;
    }
  }

  // Priority-seat calibration prediction: one shared response adjustment,
  // not a filter bank. RSP is still the unmodified assessment reference.
  // Evaluate a bounded compromise only after the existing RSP-led prediction,
  // and retain that prediction whenever the compromise is not credible.
  const baseline = refinementResult?.refinementImproved && refinementResult.refinedEvaluation
    ? refinementResult.refinedEvaluation : pass1Evaluation;
  const prioritySeats = perSeatMaximumSplCurves.filter((seat) => seat.isPrimary === true);
  let prioritySeatPrediction = { applied: false, primarySeatCount: prioritySeats.length };
  let existingPrediction = baseline;
  if (prioritySeats.length && baseline.p14Pass && baseline.assessmentBand?.valid
      && baseline.physicalEqAuthorityPassed && baseline.operatingOutputValid) {
    const authorityFor = (evaluation) => evaluateCanonicalBassAuthority({
      canonicalResult: {
        selectedCandidateId: "shared-prediction-assessment",
        canonicalPostEqRsp: evaluation.finalPostEqCurve,
        canonicalPostEqSeatResponses: evaluation.perSeatPostEqCurves,
        canonicalTargetCurve: targetCurve,
        practicalCalibrationTarget: predictorTargetCurve,
        positiveEqDemandCurve: evaluation.correctionCurve.map((p) => ({ frequency: p.frequency, demandDb: Math.max(0, p.spl) })),
        maximumSplCurveBeforeEq,
        maximumSplCurveAfterEq: maximumAfterEq.curve,
        assessmentEndHz: domains.p19EndHz,
        protectedNullRegions,
      },
      activeSubs, usableLfHz, p14TargetBasis, p18TargetBasis: selectedP18Basis,
      requestedLevel: pairedAuthorityInputs?.requestedLevel,
    });
    const baseAuthority = authorityFor(baseline);
    const primaryIds = new Set(prioritySeats.map((s) => s.seatId));
    // Use the SAME unchanged house target and achieved assessment band for
    // the listening objective. No seat is individually level-normalised.
    const seatErrors = (authority) => (authority?.alignedPostEqSeatResponses || []).map((seat) => {
      const samples = applyBassSmoothing(seat.responseData, "third").filter((p) =>
        p.frequency >= baseAuthority.assessmentStartHz && p.frequency <= baseAuthority.assessmentEndHz
        && Number.isFinite(p.spl));
      return { seatId: seat.seatId, rms: samples.length
        ? Math.sqrt(samples.reduce((sum, p) => sum + (p.spl - interpolateCorrection(targetCurve, p.frequency)) ** 2, 0) / samples.length)
        : Infinity };
    });
    const meanPrimary = (errors) => errors.filter((s) => primaryIds.has(s.seatId)).reduce((sum, s) => sum + s.rms, 0) / prioritySeats.length;
    const baseErrors = seatErrors(baseAuthority);
    const baseMean = meanPrimary(baseErrors);
    const primaryAverage = maximumSplCurveBeforeEq.map((p) => ({
      frequency: p.frequency,
      spl: prioritySeats.reduce((sum, seat) => sum + interpolateCorrection(seat.responseData, p.frequency), 0) / prioritySeats.length,
    }));
    const desired = predictRealisticPostCalibrationCorrection({
      maximumCapabilityCurve: primaryAverage, targetCurve: predictorTargetCurve,
      assessmentStartHz: domains.p19StartHz, assessmentEndHz: domains.p19EndHz,
      protectedNullRegions, activeSubs, usableLfHz, requestedSystemOutputDb: selectedOperatingOutputDb,
      globalTrimDbOverride: baseline.globalTrimDb,
    });
    const low = baseAuthority?.assessmentStartHz, high = baseAuthority?.assessmentEndHz;
    const rspSmoothed = applyBassSmoothing(baseAuthority?.alignedPostEqRsp || [], "third");
    const deltas = baseline.correctionCurve.map((p, i) => {
      if (isProtectedFrequency(p.frequency, protectedNullRegions) || !Number.isFinite(low) || !Number.isFinite(high)) return 0;
      const residual = interpolateCorrection(rspSmoothed, p.frequency) - interpolateCorrection(targetCurve, p.frequency);
      // Keep the useful seat-led compromise small. This is an internal
      // prediction constraint, not an RP22 grading threshold.
      const delta = Math.max(Math.min(0, -1.5 - residual), Math.min(Math.max(0, 1.5 - residual), desired.correctionCurve[i].spl - p.spl));
      const taper = Math.max(0, Math.min(1, Math.log2(p.frequency / low) * 12, Math.log2(high / p.frequency) * 12));
      return delta * taper;
    });
    // Smooth only the suggested common adjustment over a broad 1/6-octave
    // window: never change the existing acoustic/assessment resolution.
    const rounded = deltas.map((_, i) => {
      const p = baseline.correctionCurve[i];
      if (isProtectedFrequency(p.frequency, protectedNullRegions) || p.frequency <= low || p.frequency >= high) return 0;
      let sum = 0, count = 0;
      for (let j = 0; j < deltas.length; j++) {
        if (Math.abs(Math.log2(baseline.correctionCurve[j].frequency / p.frequency)) <= 1 / 12) {
          sum += deltas[j]; count++;
        }
      }
      return count ? sum / count : 0;
    });
    if (baseAuthority?.p19Evaluated && Number.isFinite(baseMean)) {
      for (const strength of [1, 0.75, 0.5]) {
        const correctionCurve = baseline.correctionCurve.map((p, i) => {
          const desiredDb = desired.correctionCurve[i].spl;
          // Stay within the two already headroom-limited predictions.
          const proposed = Math.max(Math.min(p.spl, desiredDb), Math.min(Math.max(p.spl, desiredDb), p.spl + strength * rounded[i]));
          return { ...p, spl: proposed };
        });
        const rawCorrectionCurve = baseline.rawCorrectionCurve.map((p, i) => ({
          ...p, spl: Math.max(Math.min(p.spl, desired.rawCorrectionCurve[i].spl),
            Math.min(Math.max(p.spl, desired.rawCorrectionCurve[i].spl), p.spl + strength * deltas[i])),
        }));
        const trial = evaluateCandidate(baseline.globalTrimDb, { correctionCurve, rawCorrectionCurve });
        if (!trial.physicalEqAuthorityPassed || !trial.p14Pass || !trial.operatingOutputValid || !trial.p18Passes) continue;
        const authority = authorityFor(trial);
        if (!authority?.p19Evaluated || !authority.p20Available || authority.requestedP14Pass !== true || authority.requestedP18Pass !== true
          || authority.achievedP14Level < baseAuthority.achievedP14Level || authority.achievedP14Db < baseAuthority.achievedP14Db - 0.1
          || authority.achievedP18Level < baseAuthority.achievedP18Level || authority.achievedP18FrequencyHz > baseAuthority.achievedP18FrequencyHz + 0.5
          || authority.achievedP19Level < baseAuthority.achievedP19Level
          || authority.achievedP19VariationDb > Math.max(baseAuthority.achievedP19VariationDb, 2)
          || authority.achievedP20VariationDb > baseAuthority.achievedP20VariationDb + 0.1) continue;
        const seatConsistencySafe = baseAuthority.perSeatP20Results.every((seat) =>
          authority.perSeatP20Results.some((s) => s.seatId === seat.seatId && s.variationDbRaw <= seat.variationDbRaw + 0.25
            && (primaryIds.has(seat.seatId) || s.level >= seat.level)));
        const errors = seatErrors(authority);
        const improvedMean = meanPrimary(errors);
        if (!seatConsistencySafe || !(improvedMean <= baseMean - 0.1)
          || errors.length !== baseErrors.length || errors.reduce((sum, s) => sum + s.rms, 0) > baseErrors.reduce((sum, s) => sum + s.rms, 0)
          || baseErrors.some((s) => primaryIds.has(s.seatId) && !errors.some((n) => n.seatId === s.seatId && n.rms <= s.rms + 0.001))) continue;
        realisticCorrectionCurve = trial.correctionCurve;
        realisticRawCorrectionCurve = trial.rawCorrectionCurve;
        realisticGlobalTrimDb = trial.globalTrimDb;
        realisticOperatingPreEqCurve = trial.operatingPreEqCurve;
        achievedPreEqCurve = trial.achievedPreEqCurve;
        unconstrainedPostEqCurve = trial.unconstrainedPostEqCurve;
        productOperatingEnvelope = trial.productOperatingEnvelope;
        productLimitAttenuationCurve = trial.productLimitAttenuationCurve || [];
        finalPostEqCurve = trial.finalPostEqCurve;
        perSeatPostEqCurves = trial.perSeatPostEqCurves;
        existingPrediction = trial;
        prioritySeatPrediction = { applied: true, primarySeatCount: prioritySeats.length,
          baselinePrimaryRmsDb: baseMean, predictedPrimaryRmsDb: improvedMean, strength };
        break;
      }
    }
  }

  // BASS-EQ-04: keep the existing ADI prediction as A, then try one
  // physically applicable primary and secondary shared residual. The target,
  // simulation, electronic alignment, and grading authority do not change.
  let sharedSeatCalibration = { layer: "A", applied: false, reason: "Existing paired or physical qualification unavailable" };
  if (prioritySeats.length && baseline.p14Pass && baseline.physicalEqAuthorityPassed) {
    const A = { ...existingPrediction, correctionCurve: realisticCorrectionCurve,
      rawCorrectionCurve: realisticRawCorrectionCurve, globalTrimDb: realisticGlobalTrimDb };
    const balanceKey = buildCurveSignature(A.correctionCurve) + ":" + A.globalTrimDb;
    let balanced = seatBalanceMemo?.get(balanceKey);
    if (!balanced) {
      const authorityForBalance = (evaluation, matchedOperatingOutput = false) => evaluateCanonicalBassAuthority({
        canonicalResult: {
          selectedCandidateId: "shared-seat-prediction",
          canonicalPostEqRsp: evaluation.finalPostEqCurve,
          canonicalPostEqSeatResponses: evaluation.perSeatPostEqCurves,
          canonicalTargetCurve: targetCurve, practicalCalibrationTarget: predictorTargetCurve,
          positiveEqDemandCurve: evaluation.correctionCurve.map(p=>({frequency:p.frequency,demandDb:Math.max(0,p.spl)})),
          maximumSplCurveBeforeEq, maximumSplCurveAfterEq: maximumAfterEq.curve,
          assessmentEndHz: domains.p19EndHz, protectedNullRegions,
          sharedSeatCalibration: matchedOperatingOutput ? { matchedOperatingOutput: true } : null,
        },
        activeSubs, usableLfHz, p14TargetBasis, p18TargetBasis: selectedP18Basis,
        requestedLevel: pairedAuthorityInputs?.requestedLevel,
      });
      const allowanceAt = prepareSourceDomainBoostAllowance({activeSubs,usableLfHz,
        maxBoostDb:OPERATING_WINDOW_MAX_BOOST_DB,requestedSystemOutputDb:selectedOperatingOutputDb});
      const boostLimits = new Map(A.correctionCurve.map(p=>[p.frequency,
        allowanceAt(p.frequency,OPERATING_WINDOW_MAX_BOOST_DB).allowedBoostDb]));
      const protectedAt = f => isProtectedFrequency(f,protectedNullRegions);
      const clampPoint = (p,desired,trim) => {
        if (protectedAt(p.frequency)) return p.spl;
        const limit = Math.min(OPERATING_WINDOW_MAX_BOOST_DB,boostLimits.get(p.frequency)??0);
        // The existing aggregate peak authority vetoes positive EQ on a raw
        // peak. Do not create a new boost on one while balancing seats.
        const peak = interpolateCorrection(maximumSplCurveBeforeEq,p.frequency)+trim-interpolateCorrection(targetCurve,p.frequency);
        const peakedLimit = peak>2.5 ? Math.min(limit,Math.max(0,p.spl)) : limit;
        return Math.max(-OPERATING_WINDOW_MAX_CUT_DB,Math.min(peakedLimit,desired));
      };
      // Solve a SINGLE system trim for the unchanged requested P14 output,
      // without rebuilding the acoustic transfer or fitting a second bank.
      const evaluateMatched = ({correctionCurve,rawCorrectionCurve}) => {
        if (!correctionCurve.length || correctionCurve.some(p=>!Number.isFinite(p.spl)
          || p.spl>OPERATING_WINDOW_MAX_BOOST_DB+1e-7 || p.spl< -OPERATING_WINDOW_MAX_CUT_DB-1e-7
          || (protectedAt(p.frequency)&&p.spl>0.05))) return null;
        const maxBoost=Math.max(0,...correctionCurve.map(p=>p.spl));
        const envelope=buildProductOperatingEnvelope({frequencyGrid:maximumSplCurveBeforeEq.map(p=>p.frequency),
          targetCurve,activeSubs,combinedEqCurve:correctionCurve,selectedOperatingOutputDb,targetBasis:p14TargetBasis});
        if (envelope.operatingMarginDb < 0) return null;
        const ceiling = maximumSplCurveBeforeEq.map(p=>({frequency:p.frequency,spl:p.spl+interpolateCorrection(correctionCurve,p.frequency)}));
        const outputAt=trim=>integrateRawResponseLevelDbC({rawCurve:capCurveToProductOperatingEnvelope(
          ceiling.map(p=>({...p,spl:p.spl+trim})),envelope.curve),lowerHz:20,upperHz:120});
        let lo=-60,hi=-maxBoost;
        if(outputAt(lo)>selectedOperatingOutputDb||outputAt(hi)<selectedOperatingOutputDb-0.01)return null;
        for(let i=0;i<18;i++){const mid=(lo+hi)/2;if(outputAt(mid)<selectedOperatingOutputDb)lo=mid;else hi=mid;}
        const trim=(lo+hi)/2;
        const trial=evaluateCandidate(trim,{correctionCurve,rawCorrectionCurve,matchedEnvelope:envelope});
        if (!trial.physicalEqAuthorityPassed || !trial.p14Pass || !trial.p18Passes
          || Math.abs(trial.finalOperatingOutputDb-selectedOperatingOutputDb)>0.05
          || maxBoost+trim>1e-7) return null;
        const authority=authorityForBalance(trial,true);
        return {evaluation:trial,authority};
      };
      balanced=chooseSharedSeatEq({baseline:A,nativeAuthority:authorityForBalance(A),target:targetCurve,
        interpolate:interpolateCorrection,evaluateMatched,clampPoint,protectedAt});
      seatBalanceMemo?.set(balanceKey,balanced);
    }
    sharedSeatCalibration=balanced.receipt;
    if(balanced.selected){
      const trial=balanced.selected;
      realisticCorrectionCurve=trial.correctionCurve;
      realisticRawCorrectionCurve=trial.rawCorrectionCurve;
      realisticGlobalTrimDb=trial.globalTrimDb;
      realisticOperatingPreEqCurve=trial.operatingPreEqCurve;
      achievedPreEqCurve=trial.achievedPreEqCurve;
      unconstrainedPostEqCurve=trial.unconstrainedPostEqCurve;
      productOperatingEnvelope=trial.productOperatingEnvelope;
      productLimitAttenuationCurve=trial.productLimitAttenuationCurve || [];
      finalPostEqCurve=trial.finalPostEqCurve;
      perSeatPostEqCurves=trial.perSeatPostEqCurves;
    }
  }

  // Candidate authority judges the response that can actually be delivered.
  // The fitter's requested curve may use local positive EQ up to the fixed
  // product-plus-room ceiling; anything above that ceiling is capability
  // limited. The fitter's unconstrained curve remains diagnostic-only.
  const achievedPeakBoostViolations = findAggregatePeakBoostViolations(
    achievedPreEqCurve, finalPostEqCurve, targetCurve,
  );
  const achievedProtectedNullBoostViolations = findAchievedProtectedNullBoostViolations(
    achievedPreEqCurve, finalPostEqCurve, protectedNullRegions,
  );
  const achievedPhysicalAuthorityViolations = [
    ...achievedPeakBoostViolations,
    ...achievedProtectedNullBoostViolations,
  ];
  const achievedPhysicalEqAuthorityPassed = achievedPhysicalAuthorityViolations.length === 0;
  // Per-seat: apply the same global trim and shared predicted correction. The
  // per-seat maximum-SPL curves (perSeatMaximumSplCurves = seatRaw − SAFETY_MARGIN)
  // are NOT level-normalised — they are built from the raw engine seats, not
  // from levelNormalisedSeats. Therefore the seat offset is the full
  // realisticGlobalTrimDb, with NO subtraction of operatingLevelOffsetDb.
  // The old "− operatingLevelOffsetDb" term was a leftover from when seats
  // started from level-normalised curves; it introduced a constant offset
  // equal to operatingLevelOffsetDb on every seat, producing a false
  // systematic P20 floor even when seatRaw == rspRaw.
  // maximumPerSeatAfterEqCurves is product-only (no correction/trim dependency).
  const maximumPerSeatAfterEqCurves = (Array.isArray(perSeatMaximumSplCurves) ? perSeatMaximumSplCurves : [])
    .filter((seat) => seat?.seatId !== "rsp" && Array.isArray(seat?.responseData))
    .map((seat) => ({
      seatId: seat.seatId,
      isPrimary: !!seat.isPrimary,
      responseData: buildMaximumSplCurveAfterEq(seat.responseData).curve,
    }));
  const seatsForMetrics = perSeatPostEqCurves.length
    ? perSeatPostEqCurves
    : [{ seatId: "rsp", isPrimary: true, responseData: finalPostEqCurve }];
  // Candidate-level seat metrics must also use the practical target so
  // candidate selection/ranking is consistent with the authoritative P19
  // (which grades against practicalCalibrationTarget in evaluateCanonicalBassAuthority).
  const seatMetrics = calculateAllSeatMetricsFromCorrected(
    seatsForMetrics,
    domains.p19StartHz,
    domains.p19EndHz,
    verticalOffsetDb,
    predictorTargetCurve,
  );
  const limits = bankLimits(eq);
  const positiveEqDemandCurve = realisticCorrectionCurve.map((point) => ({
    frequency: point.frequency,
    demandDb: Math.max(0, Number(point.spl) || 0),
  }));
  const smoothed = applyBassSmoothing(finalPostEqCurve, "third")
    .filter((point) => point.frequency >= domains.correctionStartHz && point.frequency <= domains.correctionEndHz);
  const limitedRegions = capabilityLimitedRegions(finalPostEqCurve);
  const pairedP14P18Authority = calculatePairedP14P18ProductionAuthority({
    ...(pairedAuthorityInputs || {}),
    combinedEqCurve: realisticCorrectionCurve,
    selectedCorrectionIdentity: buildCurveSignature(realisticCorrectionCurve),
  });
  const pairedP14P18Summary = buildPairedP14P18CandidateSummary(pairedP14P18Authority);
  return {
    canonical: true,
    designEqFitProfile: eq.designEqFitProfile || "standard",
    designEqFitProfileConfig: eq.designEqFitProfileConfig || null,
    startStrategy: eq.designEqFitProfile === "house_curve" ? "multi-start" : "single",
    selectedStart: eq.selectedStart ?? null,
    rawResponseCurve: rawCurve.map((point) => ({ ...point })),
    maximumSplCurveBeforeEq: (maximumSplCurveBeforeEq || []).map((point) => ({ ...point })),
    maximumSplCurveAfterEq: maximumAfterEq.curve.map((point) => ({ ...point })),
    productOperatingEnvelopeCurve: productOperatingEnvelope.curve.map((point) => ({ ...point })),
    productLimitAttenuationCurve: (productLimitAttenuationCurve || []).map((point) => ({
      frequency: point.frequency,
      attenuationDb: point.attenuationDb,
      rspBeforeProductLimit: point.rspBeforeProductLimit,
      rspAfterProductLimit: point.rspAfterProductLimit,
    })),
    productOperatingEnvelopeAuthority: productOperatingEnvelope.authority || null,
    productOperatingMarginDb: productOperatingEnvelope.operatingMarginDb,
    productOperatingHeadroomDb: productOperatingEnvelope.operatingHeadroomDb,
    productOperatingShortfallDb: productOperatingEnvelope.p14ShortfallDb,
    productExtensionBandEndHz: productOperatingEnvelope.extensionBandEndHz,
    productOperatingReferenceCapabilityDb: productOperatingEnvelope.referenceCapabilityDb,
    maximumSplSafetyMarginDb: BASS_CAPABILITY_RESERVE_DB,
    maximumSplGlobalEqTrimDb: maximumAfterEq.globalEqTrimDb,
    maximumSplAuthority: {
      method: "authoritative-position-aware-engine-envelope",
      version: "1.0.0",
      includesRoomGeometry: true,
      includesProductFrequencyResponse: true,
      includesProductOutputLimit: true,
      safetyMarginDb: BASS_CAPABILITY_RESERVE_DB,
    },
    requestedPreEqOperatingCurve: requestedPreEqCurve,
    rspBeforePeqAtOperatingLevel: achievedPreEqCurve,
    realisticGlobalTrimDb: Number.isFinite(realisticGlobalTrimDb) ? realisticGlobalTrimDb : 0,
    operatingPreEqCurve: (realisticOperatingPreEqCurve || []).map((point) => ({ ...point })),
    // Pre-smoothing correction envelope, carried verbatim from the predictor.
    rawCorrectionCurve: (realisticRawCorrectionCurve || []).map((point) => ({ ...point })),
    operatingLevelOffsetDb: Number.isFinite(operatingLevelOffsetDb) ? operatingLevelOffsetDb : 0,
    requestedOperatingLevelOffsetDb: Number.isFinite(requestedOperatingLevelOffsetDb) ? requestedOperatingLevelOffsetDb : 0,
    baseRequestedSystemOutputDb: Number.isFinite(baseRequestedSystemOutputDb) ? baseRequestedSystemOutputDb : null,
    operatingSystemOutputDb: Number.isFinite(operatingSystemOutputDb) ? operatingSystemOutputDb : null,
    selectedOperatingOutputDb: Number.isFinite(selectedOperatingOutputDb) ? selectedOperatingOutputDb : null,
    operatingOutputDiagnostics: operatingOutputDiagnostics || null,
    rawResponseSignature: buildCurveSignature(rawCurve),
    generatedFilterBank: eq.filters || [],
    unconstrainedPostEqCurve,
    finalPostEqCurve,
    combinedEqCurve: realisticCorrectionCurve,
    perSeatPostEqCurves,
    maximumPerSeatPostEqCurves: maximumPerSeatAfterEqCurves,
    capabilityLimitedRegions: limitedRegions,
    capabilityLimitedPointCount: finalPostEqCurve.filter((point) => point.capabilityLimited).length,
    pairedP14P18Authority,
    pairedP14P18Summary,
    productionHouseCurveTarget: targetCurve.map((point) => ({ ...point })),
    practicalCalibrationTarget: (Array.isArray(practicalCalibrationTarget) ? practicalCalibrationTarget : targetCurve).map((point) => ({ ...point })),
    // Explicit P19 target identity: confirms the predictor and P19 grading
    // both use the same practical calibration target authority.
    calibrationTargetIdentity: (Array.isArray(practicalCalibrationTarget) && practicalCalibrationTarget.length)
      ? "practical-calibration-target"
      : "ideal-house-target",
    fitterHouseCurveTarget: (eq.fitterHouseCurveTarget || targetCurve).map((point) => ({ ...point })),
    canonicalHouseCurveShape: targetShape.map((point) => ({ ...point })),
    canonicalVerticalOffsetDb: verticalOffsetDb,
    positiveEqDemandCurve,
    protectedNullRegions: protectedNullRegions.map((region) => ({ ...region })),
    assessmentStartHz: domains.p19StartHz,
    assessmentEndHz: domains.p19EndHz,
    correctionStartHz: domains.correctionStartHz,
    correctionEndHz: domains.correctionEndHz,
    physicalEqAuthorityPassed: achievedPhysicalEqAuthorityPassed,
    physicalAuthorityViolations: achievedPhysicalAuthorityViolations,
    achievedProtectedNullBoostViolations,
    requestedPhysicalAuthorityViolations: eq.physicalAuthorityViolations || [],
    bankValidationResult: limits,
    aggregateBankLimits: limits,
    physicalValidation: { passed: achievedPhysicalEqAuthorityPassed && limits.allOk !== false, bankLimits: limits },
    fitMetrics: {
      maximumResidualDb: eq.rspObjectiveMaxDeviationDb ?? eq.rspMaxDeviationDb ?? eq.selectedCheckpoint?.maximumAbsoluteDeviationDb ?? null,
      rmsResidualDb: eq.rspRmsDeviationDb ?? eq.selectedCheckpoint?.rmsDeviationDb ?? null,
      meanSignedResidualDb: eq.rspMeanSignedResidualDb ?? null,
      shapeRmsResidualDb: eq.rspShapeRmsDeviationDb ?? null,
      smoothedPointCount: smoothed.length,
    },
    worstSeatMaxDeviationDb: seatMetrics?.worstSeatMaxDeviationDb ?? eq.worstSeatMaxDeviationDb ?? null,
    meanSeatMaxDeviationDb: seatMetrics?.meanSeatMaxDeviationDb ?? eq.meanSeatMaxDeviationDb ?? null,
    rmsSeatTargetErrorDb: seatMetrics?.rmsSeatTargetErrorDb ?? eq.rmsSeatTargetErrorDb ?? null,
    perSeatMetrics: seatMetrics?.seatMetrics ?? eq.perSeatMetrics ?? [],
    rspObjectiveMaxDeviationDb: eq.rspObjectiveMaxDeviationDb ?? eq.rspMaxDeviationDb ?? null,
    rspRmsResidualDb: eq.rspRmsDeviationDb ?? eq.selectedCheckpoint?.rmsDeviationDb ?? null,
    rspMeanSignedResidualDb: eq.rspMeanSignedResidualDb ?? null,
    rspMeanAbsoluteResidualDb: null,
    rspShapeRmsResidualDb: eq.rspShapeRmsDeviationDb ?? null,
    designEqIterationTrace: eq.iterationTrace || [],
    designEqDetectedRegions: eq.detectedRegions || [],
    designEqCandidateAcceptanceDiagnostics: eq.candidateAcceptanceDiagnostics || [],
    designEqCandidateSelectionDiagnostics: eq.candidateSelectionDiagnostics || [],
    designEqFilterDecisionDiagnostics: eq.filterDecisionDiagnostics || [],
    rejectedEqCandidates: eq.rejectedEqCandidates || [],
    seatToleranceAdjustedCandidates: eq.seatToleranceAdjustedCandidates || [],
    seatRegressionToleranceDiagnostics: eq.seatRegressionToleranceDiagnostics || null,
    designEqStopReason: eq.stopReason || null,
    designEqSelectionReason: eq.selectionReason || null,
    designEqBankDiagnostics: eq.bankDiagnostics || null,
    houseCurveDiagnostics: eq.houseCurveDiagnostics || null,
    p19BoundedRefinementDiagnostics,
    prioritySeatPrediction,
    sharedSeatCalibration,
  };
}

export function generateCanonicalCandidatePool({
  rawCurve = [], activeSubs = [], usableLfHz = null, transitionHz = 120,
  correctionEndHz = 200, perSeatRawCurves = [], collectDiagnostics = false,
  onProgress = null, reuseExactHouseCurveEvaluations = true,
  selectedP14TargetDb = 109, p14TargetBasis = "minimum", p14TargetLevel = 1,
  p18TargetBasis = p14TargetBasis, selectedP18RequiredExtensionHz = null,
  perSourceComplexTransfers = [], cancellationComplexTransfers = null, normalizedTransferFingerprint = null,
  calibrationFingerprint = null,
  responseBasis = "sub-only", crossover = null,
  correctabilityAssessment = null,
} = {}) {
  setCorrectabilityGate(correctabilityAssessment);
  try {
  const missingInputs = [!rawCurve.length && "rawCurve", !activeSubs.length && "activeSubs"].filter(Boolean);
  if (missingInputs.length) return stampPoolAuthority({
    poolVersion: BASS_OPTIMISER_POOL_VERSION, candidates: [], selectablePool: [], poolId: null,
    generatedCandidateCount: 0, physicallyCredibleCount: 0, generationStatus: "invalid-inputs", missingInputs,
    warningMessage: `Missing mandatory optimiser input${missingInputs.length > 1 ? "s" : ""}: ${missingInputs.join(", ")}`,
  });

  const nowMs = () => typeof performance !== "undefined" ? performance.now() : Date.now();
  const startedAt = nowMs();
  const domains = resolveHouseCurveDomains(
    rawCurve.map((point) => point.frequency),
    correctionEndHz,
    transitionHz,
  );

  // ── Fixed house target: P14-normalised global vertical offset ──
  // P14 is the user's fixed total-LFE output request. Its 20–120 Hz
  // normalisation is independent of the P18 extension grade eventually achieved
  // at that output. P18 may improve when P14 is lowered and retreat when P14 is
  // raised; it must never move the P14 target or redefine the P14 integration
  // band.
  const houseCurveShape = [15, 20, 25, 31.5, 40, 50, 63, 80, 100, 120, 150, 200, 400]
    .map((f) => ({ frequency: f, offsetDb: artcousticHouseCurveOffsetAt(f) }));
  const p14AssessmentStartHz = 20;
  // The positive operating-trim headroom band is physical and fixed. P18
  // Minimum/Recommended is only a grading view over the achieved extension;
  // using it here made a display toggle alter the calculated curve.
  const requiredExtensionHz = p14AssessmentStartHz;
  const p14Normalisation = normaliseHouseCurveToP14Total({
    houseCurveShape,
    selectedP14TargetDb: Number(selectedP14TargetDb),
    requiredExtensionHz: p14AssessmentStartHz,
    upperLfeHz: 120,
  });
  let verticalOffsetDb = p14Normalisation?.operatingCurveOffsetDb;
  if (!Number.isFinite(verticalOffsetDb)) {
    // Fallback: response-anchored offset (existing approved authority).
    verticalOffsetDb = deriveProductionEqVerticalAnchor(rawCurve);
  }
  if (!Number.isFinite(verticalOffsetDb)) return stampPoolAuthority({
    poolVersion: BASS_OPTIMISER_POOL_VERSION, candidates: [], selectablePool: [], poolId: null,
    generatedCandidateCount: 0, physicallyCredibleCount: 0, generationStatus: "invalid-anchor",
    missingInputs: ["canonicalVerticalOffsetDb"], warningMessage: "Could not align the house-curve shape to the raw response.",
  });
  // Publish the target on the complete canonical response grid so graph,
  // P18 and metric authority all compare like-for-like. The fitter still only
  // applies filters inside the separate correction domain below.
  const targetCurve = buildCanonicalAbsoluteHouseCurveTarget({
    frequencyGrid: rawCurve.map((point) => point.frequency), targetAnchorDb: verticalOffsetDb,
    correctionStartHz: rawCurve[0].frequency, correctionEndHz: rawCurve.at(-1).frequency,
  });
  const targetShape = targetCurve.map((point) => ({ frequency: point.frequency, offsetDb: point.spl - verticalOffsetDb }));
  // The fitting objective is the requested house curve clipped only by the
  // fixed product-plus-room capability envelope. This lets the bank pull every
  // reachable region to the house curve while leaving genuine capability
  // shortfalls visible. Official RP22 scoring continues to use targetCurve,
  // never this constrained fitting target.
  // Resolve seat curves before computing the operating-level offset.
  const seats = (Array.isArray(perSeatRawCurves) ? perSeatRawCurves : [])
    .filter((seat) => Array.isArray(seat?.responseData) && seat.responseData.length);
  // The authoritative engine output is the maximum product-aware response at
  // each position. Reserve the same continuous-output safety margin used by
  // the P14 authority before it becomes the hard graph/EQ envelope.
  const maximumSplCurveBeforeEq = applyMaximumSplSafetyMargin(rawCurve);
  const perSeatMaximumSplCurves = seats.map((seat) => ({
    ...seat,
    responseData: applyMaximumSplSafetyMargin(seat.responseData),
  }));
  // CHANGE 1 (Stage B1): Fit against the Practical Calibration Target T(f).
  // T(f) follows the ideal house curve H(f) where the system can physically
  // achieve it, and rolls smoothly toward the broad LF capability envelope
  // where the ideal is not achievable. This prevents the EQ from demanding
  // boost beyond physical capability at the LF limit (the double-penalty that
  // arose when P19 compared against the full ideal target everywhere).
  // T(f) is derived from SMOOTH capability only (1-octave envelope) — it never
  // follows narrow modal nulls, seat-specific structure, or post-EQ irregularities.
  // P18 continues to measure extension against the ideal targetCurve H(f).
  // ── Practical Calibration Target (capability-aware, NO P18 overlay) ──
  // P18 is an ACHIEVED RESULT, not a desired LF roll-off shape. The practical
  // target starts from the House target H(f) and is reduced ONLY where genuine
  // capability/EQ feasibility requires it (combined product+room maximum, +6 dB
  // boost ceiling, −15 dB cut, protected nulls). The P18 level boundary itself
  // does NOT impose a roll-off — if an L1 system is physically capable of 20 Hz
  // or 15 Hz, it is allowed to achieve that. P18 is graded afterward from the
  // achieved −3 dB extension of the final calibrated response.
  const { capabilityEnvelope: practicalCapabilityEnvelope, practicalCalibrationTarget } =
    buildPracticalCalibrationTargetFromCapability({
      idealTargetCurve: targetCurve,
      maximumSplCurve: maximumSplCurveBeforeEq,
    });
  const capabilityConstrainedFitTarget = practicalCalibrationTarget;
  // ── Source output before and after global trim ──
  // baseRequestedSystemOutputDb is the configured LFE output level (the level
  // the headroom calculation subtracts from the manufacturer capability curve).
  // Falls back to 114 dB when no tuning is configured on the sub objects.
  const baseRequestedSystemOutputDb = getCurrentSystemSourceOutput(activeSubs);
  // ── Target-following global calibration level (cut-preferred) ──
  // Place the physical RSP against the fixed house target across the complete
  // 20–200 Hz correction band. The operating trim and PEQ bank form one
  // correction window: every non-protected local dip must remain reachable by
  // the available +6 dB boost while peaks are left for the -15 dB cut bank.
  // The operating level is placed at the highest practical position (max of
  // the boost and cut bounds), preferring additional cut over additional boost
  // — the same philosophy an experienced Trinnov or Dirac calibrator follows by
  // raising the master volume until the largest peak reaches the cut limit.
  // This operating decision is deliberately unsmoothed; one-third-octave
  // smoothing remains the separate authority for RP22 P19/P20 grading.
  // Narrow cancellation nulls remain visible and are excluded from this anchor.
  const preliminaryProtectedNullRegions = identifyProtectedNullRegions(
    rawCurve, domains.correctionStartHz, domains.correctionEndHz, verticalOffsetDb,
    activeSubs, usableLfHz, null, targetCurve,
  );
  const operatingLevelWindowDiagnostics = deriveCorrectionWindowOperatingOffsetDb({
    rawCurve,
    targetCurve,
    assessmentStartHz: domains.correctionStartHz,
    assessmentEndHz: domains.correctionEndHz,
    protectedNullRegions: preliminaryProtectedNullRegions,
    assessmentSmoothing: "none",
  });
  const requestedOperatingLevelOffsetDb = operatingLevelWindowDiagnostics.requestedOffsetDb;
  // Attenuation applies completely. Positive global gain is permitted only
  // within the least available source-domain headroom across the P14 band.
  const appliedOperatingLevelOffsetDb = clampPositiveOperatingOffset(
    requestedOperatingLevelOffsetDb,
    activeSubs,
    baseRequestedSystemOutputDb,
    requiredExtensionHz,
  );
  operatingLevelWindowDiagnostics.appliedOffsetDb = appliedOperatingLevelOffsetDb;
  operatingLevelWindowDiagnostics.positiveHeadroomLimited = appliedOperatingLevelOffsetDb < requestedOperatingLevelOffsetDb - 0.05;
  // The operating source output after global trim — this is the level the PEQ
  // headroom calculation must use (NOT the pre-trim base output).
  const operatingSystemOutputDb = Number.isFinite(baseRequestedSystemOutputDb)
    ? Number(baseRequestedSystemOutputDb) + appliedOperatingLevelOffsetDb
    : appliedOperatingLevelOffsetDb;
  // ── Source-domain operating authority (Stage C3) ──
  // The canonical source-domain operating output is the selected P14 target
  // itself — the same authority used by the P14 capability diagnostic. The
  // fitter's headroom calculation (systemCapability - operatingOutput) must
  // use this value, NOT the response-domain operatingSystemOutputDb (which
  // mixes baseRequestedSystemOutputDb with the RSP operating-level offset).
  // Domain separation:
  //   selectedOperatingOutputDb      — source-domain product operating output (= P14 target)
  //   operatingSystemOutputDb        — response-domain graph trim baseline (base + offset)
  //   appliedOperatingLevelOffsetDb  — response-domain RSP vertical shift
  const selectedOperatingOutputDb = Number.isFinite(selectedP14TargetDb)
    ? Number(selectedP14TargetDb)
    : (Number.isFinite(baseRequestedSystemOutputDb) ? baseRequestedSystemOutputDb : null);
  const operatingOutputDiagnostics = buildOperatingOutputDiagnostics(
    activeSubs, usableLfHz, selectedOperatingOutputDb, domains.correctionStartHz, domains.correctionEndHz,
  );
  const pairedAuthorityInputs = {
    activeSubs,
    perSourceComplexTransfers,
    targetBasis: p14TargetBasis,
    requestedLevel: p14TargetLevel,
    requestedTargetSplDb: selectedP14TargetDb,
    normalizedTransferFingerprint,
    calibrationFingerprint,
  };
  const levelNormalisedRawCurve = rawCurve.map((point) => ({
    ...point,
    spl: Number.isFinite(point.spl) ? point.spl + appliedOperatingLevelOffsetDb : point.spl,
  }));
  const levelNormalisedSeats = seats.map((seat) => ({
    ...seat,
    responseData: seat.responseData.map((point) => ({
      ...point,
      spl: Number.isFinite(point.spl) ? point.spl + appliedOperatingLevelOffsetDb : point.spl,
    })),
  }));
  // Physics-based cancellation verification: the 6 Hz / 10 dB candidate
  // detector identifies regions worth investigating; the complex cancellation
  // verifier confirms whether each candidate is a genuine destructive
  // cancellation (using per-source complex pressure evidence from the
  // authoritative engine) or an ordinary correctable deficit. Only verified
  // cancellation regions receive the protected-null behaviour (positive EQ =
  // 0 dB). Unverified candidates remain fully correctable within headroom.
  // Safe fallback: if complex evidence is unavailable, no region is protected.
  const identifiedProtectedNullRegions = identifyVerifiedProtectedNullRegions(
    levelNormalisedRawCurve, domains.correctionStartHz, domains.correctionEndHz, verticalOffsetDb,
    activeSubs, usableLfHz, null, targetCurve, cancellationComplexTransfers || perSourceComplexTransfers,
  );
  // Protected null regions are an explicit no-boost policy authority. Once a
  // region is verified as a destructive cancellation, positive EQ correction
  // in that region is 0 dB regardless of whether general EQ correction is
  // otherwise allowed. The correctability classifier governs broad
  // correctability; it must NOT override the explicit protected-null policy.
  // The wider response remains correctable; only the verified cancellation
  // nulls are preserved.
  const protectedNullRegions = identifiedProtectedNullRegions;
  // ── Iterative PEQ fitting: conditional on collectDiagnostics ──
  // The default production path skips the expensive Standard/Accuracy/House
  // iterative PEQ fitters. The production finalPostEqCurve is produced by
  // predictRealisticPostCalibrationCorrection (the deterministic predictor)
  // inside buildCanonicalCandidate — the fitter's filter bank is never applied
  // to the response. The fitters run ONLY when collectDiagnostics=true, so
  // dealer-facing diagnostic panels can display a representative PEQ bank.
  const runIterativeFitters = !!collectDiagnostics;
  const totalTasks = runIterativeFitters ? (FIT_PROFILES.length + 1) : 1;
  let completedTasks = 0;
  const report = (phase) => onProgress?.({ phase, completedTasks, totalTasks, completedRequests: completedTasks, totalRequests: totalTasks });
  report("Canonical target aligned");

  const fitOptions = (profile, initialFilters = []) => ({
    targetAnchorDb: verticalOffsetDb,
    p14TargetDb: Number(selectedP14TargetDb),
    canonicalTargetCurve: capabilityConstrainedFitTarget,
    protectedNullRegions,
    fitProfile: profile,
    assessmentStartHz: domains.correctionStartHz,
    assessmentEndHz: domains.correctionEndHz,
    collectDiagnostics,
    initialFilters,
    requestedSystemOutputDb: selectedOperatingOutputDb,
  });
  const eqResults = [];
  let standardFitTimeMs = 0;
  let accuracyFitTimeMs = 0;
  let houseCurveFitTimeMs = 0;
  let houseEq = null;

  if (runIterativeFitters) {
    const standardFitStartedAt = nowMs();
    const standardEq = calculateDesignEqCurve(levelNormalisedRawCurve, usableLfHz, activeSubs, fitOptions("standard"));
    standardFitTimeMs = nowMs() - standardFitStartedAt;
    eqResults.push(standardEq);
    completedTasks += 1;
    report("Canonical standard fit complete");
    // Seed the Accuracy and house-curve fitters from the standard fit's seed
    // checkpoint — a physically valid checkpoint with enabled filters that
    // improves RMS meaningfully without worsening max residual by more than a
    // small tolerance. Falls back to the selected checkpoint filters only if no
    // useful seed field exists. Never forces a seed when none qualified.
    const seedSource = (standardEq.standardSeedFilters && standardEq.standardSeedFilters.length)
      ? standardEq.standardSeedFilters
      : (standardEq.bestSeedFilters && standardEq.bestSeedFilters.length)
        ? standardEq.bestSeedFilters
        : (standardEq.filters || []);
    const seed = seedSource.filter((filter) => filter?.enabled);
    const accuracyFitStartedAt = nowMs();
    const accuracyEq = calculateDesignEqCurve(levelNormalisedRawCurve, usableLfHz, activeSubs, fitOptions("accuracy", seed));
    accuracyFitTimeMs = nowMs() - accuracyFitStartedAt;
    eqResults.push(accuracyEq);
    completedTasks += 1;
    report("Canonical accuracy fit complete");
    const houseCurveFitStartedAt = nowMs();
    houseEq = calculateHouseCurveEqCurve(levelNormalisedRawCurve, levelNormalisedSeats, usableLfHz, activeSubs, {
      ...fitOptions("house_curve", seed),
      assessmentStartHz: domains.p19StartHz,
      assessmentEndHz: domains.p19EndHz,
      fitStartHz: domains.correctionStartHz,
      fitEndHz: domains.correctionEndHz,
      correctionStartHz: domains.correctionStartHz,
      correctionEndHz: domains.correctionEndHz,
      reuseExactEvaluations: reuseExactHouseCurveEvaluations,
    });
    houseCurveFitTimeMs = nowMs() - houseCurveFitStartedAt;
    eqResults.push(houseEq);
    completedTasks += 1;
    report("Canonical house-curve fit complete");
  } else {
    // Deterministic-only path: minimal eq stub. buildCanonicalCandidate uses
    // predictRealisticPostCalibrationCorrection for the production curve —
    // the eq object contributes only diagnostic fields (all empty/null here).
    // The filter bank is empty; filterBankSignature reflects "no iterative
    // fitting" so cache identity is deterministic and stable.
    eqResults.push({
      designEqFitProfile: "deterministic",
      designEqFitProfileConfig: null,
      selectedStart: "deterministic",
      filters: [],
      curve: levelNormalisedRawCurve.map((point) => ({ ...point })),
      combinedEqCurve: [],
      fitterHouseCurveTarget: targetCurve,
      // Not-evaluated semantics: the iterative fitter never ran, so its own
      // physical-authority and bank-validation gates were not exercised.
      // The candidate's separate achieved-curve physicalEqAuthorityPassed
      // (computed in buildCanonicalCandidate from the actual finalPostEqCurve)
      // and bankValidationResult (from bankLimits on the actual empty bank)
      // remain the real authorities — those ARE evaluated and are correct.
      physicalEqAuthorityPassed: null,
      physicalAuthorityViolations: [],
      bankValidationPassed: null,
      bankLimits: { allOk: true, boostLimitOk: true, cutLimitOk: true, sourceDomainHeadroomOk: true, maxAggregateBoostDb: 0, maxAggregateBoostHz: null, maxAggregateCutDb: 0, maxAggregateCutHz: null },
      bankDiagnostics: { selectedBankLimits: { allOk: true, boostLimitOk: true, cutLimitOk: true, sourceDomainHeadroomOk: true, maxAggregateBoostDb: 0, maxAggregateBoostHz: null, maxAggregateCutDb: 0, maxAggregateCutHz: null } },
      rspObjectiveMaxDeviationDb: null,
      rspMaxDeviationDb: null,
      rspRmsDeviationDb: null,
      rspMeanSignedResidualDb: null,
      rspShapeRmsDeviationDb: null,
      iterationTrace: [],
      detectedRegions: [],
      candidateAcceptanceDiagnostics: [],
      candidateSelectionDiagnostics: [],
      filterDecisionDiagnostics: [],
      rejectedEqCandidates: [],
      seatToleranceAdjustedCandidates: [],
      seatRegressionToleranceDiagnostics: null,
      stopReason: "deterministic-prediction-no-iterative-fitting",
      selectionReason: "Deterministic calibration prediction — iterative PEQ fitting skipped (collectDiagnostics=false)",
      houseCurveDiagnostics: null,
      worstSeatMaxDeviationDb: null,
      meanSeatMaxDeviationDb: null,
      rmsSeatTargetErrorDb: null,
      perSeatMetrics: [],
    });
    completedTasks += 1;
    report("Canonical deterministic prediction complete");
  }

  const seatBalanceMemo = new Map();
  const eqCandidates = eqResults.map((eq) => buildCanonicalCandidate({
    rawCurve, maximumSplCurveBeforeEq, levelNormalisedRawCurve,
    operatingLevelOffsetDb: appliedOperatingLevelOffsetDb,
    perSeatRawCurves: levelNormalisedSeats, perSeatMaximumSplCurves,
    eq, domains, targetCurve, targetShape, verticalOffsetDb, protectedNullRegions,
    baseRequestedSystemOutputDb, operatingSystemOutputDb, requestedOperatingLevelOffsetDb,
    selectedOperatingOutputDb, operatingOutputDiagnostics, pairedAuthorityInputs, activeSubs, p14TargetBasis, usableLfHz,
    practicalCalibrationTarget,
    seatBalanceMemo, p18RequiredExtensionHz: selectedP18RequiredExtensionHz || p18ThresholdHzForLevel(p18TargetBasis, 1),
    p18TargetBasis,
  }));

  // ── Partial-bank salvage ──
  // When a generated bank fails validation, create sanitised and cut-only
  // candidates from the same filters. Safe cuts are retained; unsafe boosts
  // are removed. One impossible boost does not discard unrelated valid cuts.
  const salvagedCandidates = [];
  const salvageDiagnosticsByProfile = {};
  const salvageTriggerDiagnosticsByProfile = {};
  for (let i = 0; i < eqResults.length; i++) {
    const eq = eqResults[i];
    const baseProfile = eq.designEqFitProfile || (i === 0 ? "standard" : i === 1 ? "accuracy" : "house_curve");
    // ── Explicit validation authority ──
    // A normal full-bank candidate is proven valid only when physical authority
    // is explicitly passed AND the profile-specific bank result is explicitly
    // true. Missing/undefined validation metadata is NOT proof of safety — it
    // triggers salvage so the bank is revalidated from first principles.
    const profileBankAllOk = eq.designEqFitProfile === "house_curve"
      ? eq.bankLimits?.allOk
      : eq.bankDiagnostics?.selectedBankLimits?.allOk;
    // The deterministic stub has no iterative fitter output to salvage —
    // its physicalEqAuthorityPassed/bankValidationPassed are null (not
    // evaluated), and its filter bank is empty by design. Skip salvage
    // explicitly so null semantics don't trigger a pointless empty-bank
    // salvage pass.
    const isDeterministicStub = eq.designEqFitProfile === "deterministic";
    const normalBankIsProvenValid = isDeterministicStub
      ? true
      : (eq.physicalEqAuthorityPassed === true
        && (eq.bankValidationPassed === true || profileBankAllOk === true));
    const eqBankFails = !normalBankIsProvenValid;
    salvageTriggerDiagnosticsByProfile[baseProfile] = {
      designEqFitProfile: eq.designEqFitProfile,
      isDeterministicStub,
      physicalEqAuthorityPassed: eq.physicalEqAuthorityPassed,
      bankValidationPassed: eq.bankValidationPassed,
      profileBankAllOk,
      normalBankIsProvenValid,
      eqBankFails,
      salvageInvoked: eqBankFails,
    };
    if (!eqBankFails) continue;
    const salvageProfile = baseProfile === "house_curve"
      ? { ...DESIGN_EQ_FIT_PROFILES.accuracy, id: "house_curve", preserveP14: false, maximumCutDb: 15 }
      : (DESIGN_EQ_FIT_PROFILES[baseProfile] || DESIGN_EQ_FIT_PROFILES.standard);
    const salvage = salvagePartialBank({
      filters: eq.filters || [],
      rawCurve: levelNormalisedRawCurve,
      activeSubs,
      usableLfHz,
      requestedSystemOutputDb: selectedOperatingOutputDb,
      profile: salvageProfile,
      protectedNullRegions,
      canonicalTargetCurve: targetCurve,
      anchorDb: verticalOffsetDb,
    });
    salvageDiagnosticsByProfile[baseProfile] = salvage.diagnostics;
    if (salvage.sanitisedFilters.length > 0 && salvage.sanitisedBankLimits.allOk) {
      const sanitisedEq = buildSalvageEqResult({
        originalEq: eq,
        salvageFilters: salvage.sanitisedFilters,
        bankLimits: salvage.sanitisedBankLimits,
        profileMarker: `${baseProfile}_sanitised`,
        rawCurve: levelNormalisedRawCurve,
        canonicalTargetCurve: targetCurve,
        protectedNullRegions,
        stopReason: `salvaged sanitised bank — ${salvage.sanitisedFilters.length} filter(s) retained`,
      });
      salvagedCandidates.push(buildCanonicalCandidate({
        rawCurve, maximumSplCurveBeforeEq, levelNormalisedRawCurve,
        operatingLevelOffsetDb: appliedOperatingLevelOffsetDb,
        perSeatRawCurves: levelNormalisedSeats, perSeatMaximumSplCurves,
        eq: sanitisedEq, domains, targetCurve, targetShape,
        verticalOffsetDb, protectedNullRegions,
        baseRequestedSystemOutputDb, operatingSystemOutputDb, requestedOperatingLevelOffsetDb,
        selectedOperatingOutputDb, operatingOutputDiagnostics, pairedAuthorityInputs, activeSubs, p14TargetBasis,
        usableLfHz, practicalCalibrationTarget,
        seatBalanceMemo, p18RequiredExtensionHz: selectedP18RequiredExtensionHz || p18ThresholdHzForLevel(p18TargetBasis, 1),
        p18TargetBasis,
      }));
    }
    if (salvage.cutOnlyFilters.length > 0 && salvage.cutOnlyBankLimits.allOk) {
      const cutOnlyEq = buildSalvageEqResult({
        originalEq: eq,
        salvageFilters: salvage.cutOnlyFilters,
        bankLimits: salvage.cutOnlyBankLimits,
        profileMarker: `${baseProfile}_cut_only`,
        rawCurve: levelNormalisedRawCurve,
        canonicalTargetCurve: targetCurve,
        protectedNullRegions,
        stopReason: `salvaged cut-only bank — ${salvage.cutOnlyFilters.length} cut filter(s) retained`,
      });
      salvagedCandidates.push(buildCanonicalCandidate({
        rawCurve, maximumSplCurveBeforeEq, levelNormalisedRawCurve,
        operatingLevelOffsetDb: appliedOperatingLevelOffsetDb,
        perSeatRawCurves: levelNormalisedSeats, perSeatMaximumSplCurves,
        eq: cutOnlyEq, domains, targetCurve, targetShape,
        verticalOffsetDb, protectedNullRegions,
        baseRequestedSystemOutputDb, operatingSystemOutputDb, requestedOperatingLevelOffsetDb,
        selectedOperatingOutputDb, operatingOutputDiagnostics, pairedAuthorityInputs, activeSubs, p14TargetBasis,
        usableLfHz, practicalCalibrationTarget,
        seatBalanceMemo, p18RequiredExtensionHz: selectedP18RequiredExtensionHz || p18ThresholdHzForLevel(p18TargetBasis, 1),
        p18TargetBasis,
      }));
    }
  }

  // Identity candidate — a valid no-EQ fallback. Uses the level-normalised
  // raw response as both the pre-EQ and post-EQ curve. No filters, no EQ
  // correction, zero headroom consumption. Physically credible by definition.
  const identityEq = {
    designEqFitProfile: "identity",
    designEqFitProfileConfig: null,
    selectedStart: "identity",
    filters: [],
    curve: levelNormalisedRawCurve.map((point) => ({ ...point })),
    combinedEqCurve: [],
    fitterHouseCurveTarget: targetCurve,
    physicalEqAuthorityPassed: true,
    physicalAuthorityViolations: [],
    bankLimits: { allOk: true, boostLimitOk: true, cutLimitOk: true, sourceDomainHeadroomOk: true, maxAggregateBoostDb: 0, maxAggregateBoostHz: null, maxAggregateCutDb: 0, maxAggregateCutHz: null },
    bankDiagnostics: { selectedBankLimits: { allOk: true, boostLimitOk: true, cutLimitOk: true, sourceDomainHeadroomOk: true, maxAggregateBoostDb: 0, maxAggregateBoostHz: null, maxAggregateCutDb: 0, maxAggregateCutHz: null } },
    bankValidationPassed: true,
    rspObjectiveMaxDeviationDb: null,
    rspMaxDeviationDb: null,
    rspRmsDeviationDb: null,
    rspMeanSignedResidualDb: null,
    rspShapeRmsDeviationDb: null,
    iterationTrace: [],
    detectedRegions: [],
    candidateAcceptanceDiagnostics: [],
    candidateSelectionDiagnostics: [],
    filterDecisionDiagnostics: [],
    rejectedEqCandidates: [],
    seatToleranceAdjustedCandidates: [],
    seatRegressionToleranceDiagnostics: null,
    stopReason: "identity — no EQ applied",
    selectionReason: "Identity candidate — no EQ applied",
    houseCurveDiagnostics: null,
    worstSeatMaxDeviationDb: null,
    meanSeatMaxDeviationDb: null,
    rmsSeatTargetErrorDb: null,
    perSeatMetrics: [],
  };
  const identityCandidate = buildCanonicalCandidate({
    rawCurve, maximumSplCurveBeforeEq, levelNormalisedRawCurve,
    operatingLevelOffsetDb: appliedOperatingLevelOffsetDb,
    perSeatRawCurves: levelNormalisedSeats, perSeatMaximumSplCurves,
    eq: identityEq, domains, targetCurve, targetShape, verticalOffsetDb, protectedNullRegions,
    baseRequestedSystemOutputDb, operatingSystemOutputDb, requestedOperatingLevelOffsetDb,
    selectedOperatingOutputDb, operatingOutputDiagnostics, pairedAuthorityInputs, activeSubs, p14TargetBasis, usableLfHz,
    practicalCalibrationTarget,
    seatBalanceMemo, p18RequiredExtensionHz: selectedP18RequiredExtensionHz || p18ThresholdHzForLevel(p18TargetBasis, 1),
    p18TargetBasis,
  });
  const candidates = annotateCandidatePoolForHouseCurveRanking([...eqCandidates, ...salvagedCandidates, identityCandidate]);
  for (const candidate of candidates) { candidate.responseBasis = responseBasis; candidate.crossover = crossover; }
  const __canonicalTrace__ = {
    receivedCollectDiagnostics: collectDiagnostics,
    profiles: eqResults.map((eq, i) => {
      const candidate = candidates[i];
      const eqTrace = eq.__designEqTrace__ || {};
      return {
        profile: eq.designEqFitProfile || (i === 0 ? "standard" : i === 1 ? "accuracy" : "house_curve"),
        inputCollectDiagnostics: eqTrace.inputCollectDiagnostics ?? null,
        detectedRegionCount: eqTrace.detectedRegionCount ?? null,
        appendTrialCount: eqTrace.appendTrialCount ?? null,
        revisionTrialCount: eqTrace.revisionTrialCount ?? null,
        candidateAcceptanceDiagnosticsCount: eqTrace.candidateAcceptanceDiagnosticsCount ?? null,
        finalEnabledFilterCount: (eq.filters || []).filter((f) => f.enabled).length,
        finalFilterBankSignature: buildFilterBankSignature({ generatedFilterBank: eq.filters }),
        stopReason: eqTrace.stopReason ?? eq.stopReason ?? null,
        designEqCandidateAcceptanceDiagnosticsCountAfterMapping: Array.isArray(candidate?.designEqCandidateAcceptanceDiagnostics)
          ? candidate.designEqCandidateAcceptanceDiagnostics.length : null,
      };
    }),
    salvagedCandidateCount: salvagedCandidates.length,
    salvageDiagnosticsByProfile,
    salvageTriggerDiagnosticsByProfile,
  };
  const rawSelectablePool = candidates.filter(isPhysicallyCredibleBassCandidate);
  // Minimum improvement guard: salvaged candidates must materially improve
  // at least one ranking metric versus identity to remain selectable.
  const identityForGuard = candidates.find((c) => c.designEqFitProfile === "identity");
  const identityRmsForGuard = identityForGuard?.houseCurveRankingRmsResidualDb;
  const identityMaxForGuard = identityForGuard?.houseCurveRankingMaxResidualDb;
  const MIN_SALVAGE_IMPROVEMENT_DB = 0.05;
  const isSalvagedProfile = (profile) => typeof profile === "string"
    && (profile.endsWith("_sanitised") || profile.endsWith("_cut_only"));
  const selectablePool = rawSelectablePool.filter((candidate) => {
    if (!isSalvagedProfile(candidate.designEqFitProfile)) return true;
    const rms = candidate.houseCurveRankingRmsResidualDb;
    const max = candidate.houseCurveRankingMaxResidualDb;
    const rmsImprovement = Number.isFinite(identityRmsForGuard) && Number.isFinite(rms)
      ? identityRmsForGuard - rms : 0;
    const maxImprovement = Number.isFinite(identityMaxForGuard) && Number.isFinite(max)
      ? identityMaxForGuard - max : 0;
    return rmsImprovement > MIN_SALVAGE_IMPROVEMENT_DB || maxImprovement > MIN_SALVAGE_IMPROVEMENT_DB;
  });
  const eqSelectableCount = selectablePool.filter((c) => c.designEqFitProfile !== "identity").length;
  const identityOnlyFallback = eqSelectableCount === 0 && selectablePool.length > 0;
  const endedAt = nowMs();
  const poolId = `canonical:${buildCurveSignature(rawCurve)}:${activeSubs.length}:${seats.length}:${verticalOffsetDb.toFixed(4)}`;
  // Mark diagnosticsIncluded: true ONLY when collectDiagnostics was requested
  // AND the real production candidates actually carry acceptance diagnostic
  // arrays. This is a cache-capability flag — it never changes EQ behaviour,
  // ranking, targets, filters, or P14/P18/P19/P20.
  const diagnosticsIncluded = !!collectDiagnostics && candidates.some((candidate) =>
    Array.isArray(candidate?.designEqCandidateAcceptanceDiagnostics)
    && candidate.designEqCandidateAcceptanceDiagnostics.length > 0
  );
  return stampPoolAuthority({
    poolVersion: BASS_OPTIMISER_POOL_VERSION,
    candidates,
    selectablePool,
    poolId,
    generatedCandidateCount: candidates.length,
    physicallyCredibleCount: selectablePool.length,
    standardFitCount: 1,
    accuracyFitCount: 1,
    houseCurveFitCount: 1,
    identityFitCount: 1,
    generationStatus: "complete",
    missingInputs: [],
    warningMessage: identityOnlyFallback
      ? "No physically valid EQ bank was available. Results show the achieved response without Design EQ."
      : null,
    canonical: true,
    diagnosticsIncluded,
    salvageDiagnostics: salvageDiagnosticsByProfile,
    __canonicalTrace__,
    canonicalVerticalOffsetDb: verticalOffsetDb,
    operatingLevelOffsetDb: appliedOperatingLevelOffsetDb,
    requestedOperatingLevelOffsetDb,
    baseRequestedSystemOutputDb,
    operatingSystemOutputDb,
    selectedOperatingOutputDb,
    operatingOutputDiagnostics,
    operatingLevelWindowDiagnostics,
    canonicalHouseCurveShape: targetShape,
    canonicalTargetCurve: targetCurve,
    protectedNullRegions,
    transitionHz,
    performanceSummary: {
      totalOptimiserTimeMs: endedAt - startedAt,
      requestCount: 1,
      profileCount: totalTasks,
      uniqueCoreFitCount: totalTasks,
      iterativeFittingSkipped: !runIterativeFitters,
      deterministicPredictionOnly: !runIterativeFitters,
      standardFitCount: runIterativeFitters ? 1 : 0,
      accuracyFitCount: runIterativeFitters ? 1 : 0,
      houseCurveFitCount: runIterativeFitters ? 1 : 0,
      coreFitTimeMs: standardFitTimeMs + accuracyFitTimeMs + houseCurveFitTimeMs,
      selectedDiagnosticFitTimeMs: 0,
      standardFitTimeMs,
      accuracyFitTimeMs,
      houseCurveFitTimeMs,
      candidateAssemblyTimeMs: Math.max(0, endedAt - startedAt - standardFitTimeMs - accuracyFitTimeMs - houseCurveFitTimeMs),
      selectedRevisionCandidateCount: eqResults.reduce((sum, eq) => sum + (eq?.revisionDiagnostics?.revisionAttemptCount || 0), 0),
      completedBankEvaluationCount: eqResults.reduce((sum, eq) =>
        sum + (eq?.bankDiagnostics?.completedBankEvaluationCount || 0), 0),
      bankValidationRequests: houseEq?.operationCounts?.bankValidationRequests || 0,
      uniqueBankValidations: houseEq?.operationCounts?.uniqueBankValidations || 0,
      reusedBankValidations: houseEq?.operationCounts?.reusedBankValidations || 0,
      filterResponseRequests: houseEq?.operationCounts?.filterResponseRequests || 0,
      uniqueFilterResponses: houseEq?.operationCounts?.uniqueFilterResponses || 0,
      metricGridPreparationRequests: houseEq?.operationCounts?.metricGridPreparationRequests || 0,
      uniqueMetricGridPreparations: houseEq?.operationCounts?.uniqueMetricGridPreparations || 0,
      curveEvaluationRequests: houseEq?.operationCounts?.curveEvaluationRequests || 0,
      reusedCurveEvaluationRequests: houseEq?.operationCounts?.reusedCurveEvaluationRequests || 0,
      perSeatMetricEvaluations: houseEq?.operationCounts?.perSeatMetricEvaluations || 0,
      candidateBankValidationTimeMs: houseEq?.operationCounts?.candidateBankValidationTimeMs || 0,
      perSeatEvaluationTimeMs: houseEq?.operationCounts?.perSeatEvaluationTimeMs || 0,
      candidateBankCount: candidates.length,
      seatCount: seats.length,
    },
  });
  } finally {
    clearCorrectabilityGate();
  }
}
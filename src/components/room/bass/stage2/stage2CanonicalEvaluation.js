// stage2CanonicalEvaluation.js
// Core Stage 2 canonical evaluation: takes a Stage 1 finalist (geometric
// acoustic-centre positions) and evaluates it through the FULL canonical
// bass authority pipeline at the selected P14 target.
//
// Pipeline:
//   Stage 1 finalist coordinates
//   → build sources (selected sub model at finalist positions)
//   → simulateAuthoritativeBassResponse (product-aware room/modal transfer)
//   → rawCurve + perSeatRawCurves
//   → generateCanonicalCandidatePool (selected P14 target)
//   → selectCandidateFromPool (best EQ candidate)
//   → buildFinalOptimisedBassResponse (canonical result)
//   → evaluateCanonicalBassAuthority (P14/P18/P19/P20 authority)
//   → extract per-seat P19/P20 + assessment band + headroom
//
// This module reuses the EXISTING production authority. It does NOT create
// placement-specific P19/P20 maths.

import { deriveResponseAnchoredTarget } from '@/components/utils/houseCurveTargetAuthority';
import { assessLocalOutput } from '../stage1/localOutputProtection';
import { combineTunedResponse, combinedResponseCurves, tuneComplexTransfers } from "../combinedTuningResponse";
import { simulateAuthoritativeBassResponse } from "../authoritativeBassResponseEngine";
import { generateCanonicalCandidatePool } from "@/components/utils/canonicalBassOptimiser";
import { selectCandidateFromPool } from "@/components/utils/bassCandidatePoolSelection";
import { buildFinalOptimisedBassResponse } from "../finalOptimisedBassResponse";
import { evaluateCanonicalBassAuthority } from "@/components/utils/canonicalBassAuthorityEvaluation";
import { resolveSubwooferBassCapability } from "@/components/utils/speakerModelResolver";
import { MODELS, normaliseModelKey } from "@/components/models/speakers/registry";
import { BASS_NORMALIZED_PHYSICS_DEFAULTS } from "../bassPhysicsDefaults";
import { isFrontWallPosition, mountedBottomHeightM } from "@/components/utils/subwooferMounting";
import { STAGE2_PRODUCT_ENGINEERING_VERSION, STAGE2_CANONICAL_VERSION } from "./stage2Constants";
import { deriveCentreZ, getCabinetHeightM } from "@/components/utils/subwooferInstanceMigration";
import { resolveCabinetCentre, validateCabinetBoundary, validateCabinetOverlap, COORDINATE_SPACE } from "./installableWallCentreAuthority";
import { gradeP19FromRaw, gradeP20FromRaw } from "../completedBassResultPersistence";
import { buildAuthoritativeAutoAlignDelays } from "../useAuthoritativeBassResponse";
import { searchDelayOnly, searchLevelAndDelay, resumWithTuning } from "./stage2TuningSearch";

// ── Pure curve helpers (inlined to avoid React-dependent imports) ─────────

function responseCurve(response) {
  const raw = (response?.freqsHz || []).map((frequency, index) => ({
    frequency,
    spl: Number.isFinite(response?.splDb?.[index]) ? response.splDb[index] : null,
  })).filter((point) => Number.isFinite(point.frequency) && point.frequency > 0).sort((a, b) => a.frequency - b.frequency);
  return raw.filter((point, index) => !raw[index + 1] || Math.abs(point.frequency - raw[index + 1].frequency) >= 1e-9);
}

export function buildResponseCurves(seatResponses) {
  return {
    rspRawCurve: responseCurve(seatResponses?.rsp),
    perSeatRawCurves: Object.entries(seatResponses || {})
      .filter(([seatId]) => seatId !== "rsp")
      .map(([seatId, response]) => ({
        seatId,
        responseData: responseCurve(response).filter((point) => Number.isFinite(point.spl)),
      }))
      .filter((seat) => seat.responseData.length > 0),
  };
}

// ── Physics builder ──────────────────────────────────────────────────────

function buildStage2Physics() {
  return {
    ...BASS_NORMALIZED_PHYSICS_DEFAULTS,
    // Match the production path: product source curve, no late field,
    // no modal propagation phase (ab_corrected strategy).
    rewSourceCurveMode: "product",
    disableLateField: true,
    disableModalPropagationPhase: true,
  };
}

// ── Source builder ───────────────────────────────────────────────────────

// Mirrors the production POSITION_LABELS used by buildAuthoritativeAutoAlignDelays
// for sub ID generation (front-sub-left, front-sub-right, rear-sub-left, ...).
const STAGE2_POSITION_LABELS = ["left", "right"];

export function buildStage2Sources(finalist, roomDims, selectedSubModel, amplifierPowerPerSubW, subwooferBottomHeightM, rspPosition, zeroTuning = false, frontOrientation = null, rearOrientation = null) {
  const W = Number(roomDims.widthM);
  const L = Number(roomDims.lengthM);
  const fallbackModelKey = normaliseModelKey(selectedSubModel);

  // A finalist may move an installed source, but it must not replace that
  // source's model or acoustic height. Carry these per-source values through
  // preview so the same applied instances produce the same canonical result.
  // Orientation is resolved per source from the project's front/rear group
  // orientation (a horizontal SUB4-12 swaps width and height), falling back to
  // an explicit source override if the finalist carries one.
  const sourceDescriptors = finalist.sources.map((source) => {
    const modelKey = normaliseModelKey(source?.modelKey || source?.model || fallbackModelKey);
    const bottomHeightM = Number.isFinite(Number(source?.bottomHeightM))
      ? Math.max(0, Number(source.bottomHeightM))
      : mountedBottomHeightM(isFrontWallPosition(Number(source?.yNorm) * L, modelKey), subwooferBottomHeightM,
        { x: Number(source?.xNorm) * W, y: Number(source?.yNorm) * L }, roomDims);
    const group = Number(source?.yNorm) < 0.5 ? "front" : "rear";
    const orientation = source?.orientation
      || (group === "front" ? frontOrientation : rearOrientation)
      || null;
    return {
      modelKey,
      bottomHeightM,
      orientation,
      centreZ: deriveCentreZ({ bottomHeightM, model: modelKey, orientation }),
      cabinetHeightM: getCabinetHeightM(modelKey, orientation),
    };
  });

  // Convert normalized wall points into physically installable cabinet centres
  // BEFORE the source reaches the acoustic simulation. A cabinet mounted to the
  // front/rear wall has finite depth: its centre sits half the depth inside the
  // room plus the existing wall buffer, never on the wall plane itself. The
  // exact coordinates evaluated here are the coordinates offered to the user
  // (no post-evaluation shift). Wall identity (front/rear) is derived from the
  // normalized yNorm, kept separate from the physical centre y.
  // Each source carries an EXPLICIT coordinateSpace. A wall reference is
  // resolved ONCE into a physical cabinet centre; an already-resolved cabinet
  // centre passes through unchanged. The domain is never inferred from
  // whether yNorm happens to sit near 0 or 1. Orientation is passed so a
  // horizontal SUB4-12 resolves its correct cabinet width for boundary checks.
  const sourcePositions = finalist.sources.map((s, index) => {
    const centre = resolveCabinetCentre({
      roomDims,
      xNorm: s.xNorm,
      yNorm: s.yNorm,
      coordinateSpace: s.coordinateSpace,
      modelKey: sourceDescriptors[index].modelKey,
      orientation: sourceDescriptors[index].orientation,
    });
    return {
      x: centre.x,
      y: centre.y,
      z: sourceDescriptors[index].centreZ,
      mountingWall: centre.mountingWall,
      cabinetWidthM: centre.cabinetWidthM,
      cabinetDepthM: centre.cabinetDepthM,
    };
  });

  const frontSubsLive = [];
  const rearSubsLive = [];
  finalist.sources.forEach((s, i) => {
    const entry = { position: sourcePositions[i] };
    if (s.yNorm < 0.5) frontSubsLive.push(entry);
    else rearSubsLive.push(entry);
  });

  const autoAlignDelays = buildAuthoritativeAutoAlignDelays({
    enabled: true,
    rspPosition,
    frontSubsLive,
    rearSubsLive,
    frontSubsCfg: null,
    rearSubsCfg: null,
  });

  let frontIdx = 0;
  let rearIdx = 0;
  return finalist.sources.map((s, i) => {
    const group = s.yNorm < 0.5 ? "front" : "rear";
    const indexInGroup = group === "front" ? frontIdx++ : rearIdx++;
    const canonicalId = `${group}-sub-${STAGE2_POSITION_LABELS[indexInGroup] ?? indexInGroup}`;
    const autoDelay = autoAlignDelays[canonicalId] ?? 0;
    const descriptor = sourceDescriptors[i];
    return {
      // Preserve an explicitly supplied sourceId (coordinated candidate
      // identity contract). Ordinary Stage 2 finalists without a sourceId
      // fall back to the existing generated identity. This is the identity
      // layer only — positions, orientations and acoustic calculations are
      // unchanged.
      id: s?.sourceId || `stage2-src-${i + 1}`,
      modelKey: descriptor.modelKey,
      bassCapability: resolveSubwooferBassCapability(descriptor.modelKey),
      subwooferAmplifierPowerW: amplifierPowerPerSubW,
      x: sourcePositions[i].x,
      y: sourcePositions[i].y,
      z: descriptor.centreZ,
      // Cabinet orientation resolved from the project's front/rear group
      // orientation. Preserved so confirmation re-summation and downstream
      // consumers see the same orientation the placement was evaluated with.
      orientation: descriptor.orientation,
      // Wall identity (front/rear) the placement was authored for, preserved
      // separately from the physical centre y (which is inside the room).
      mountingWall: sourcePositions[i].mountingWall,
      // Cabinet extents carried so the placement validator can check the full
      // cabinet volume stays inside the room and detect cabinet-to-cabinet
      // overlap without re-resolving dimensions.
      cabinetWidthM: sourcePositions[i].cabinetWidthM,
      cabinetDepthM: sourcePositions[i].cabinetDepthM,
      cabinetHeightM: descriptor.cabinetHeightM,
      // Preserve normalised position for front/rear group splitting in
      // delay/level tuning search (confirmation phase re-summation).
      yNorm: s.yNorm,
      xNorm: s.xNorm,
      // When zeroTuning=true, all tuning is zero so per-source per-seat
      // complex transfers can be captured for later re-summation with
      // any tuning variant (placement-only, delay-only, level+delay).
      tuning: {
        gainDb: 0,
        delayMs: zeroTuning ? 0 : autoDelay,
        polarity: 0,
      },
      // Auto-align delay stored separately for placement-only re-summation
      autoAlignDelayMs: autoDelay,
    };
  });
}

// ── Usable LF / transition ───────────────────────────────────────────────

export function computeUsableLfHz(sources) {
  const usable = sources
    .map((sub) => MODELS.find((model) => model.key === normaliseModelKey(sub.modelKey))?.approvedUsableLfHzMinus6dB)
    .filter(Number.isFinite);
  return usable.length ? Math.max(...usable) : null;
}

export function computeTransitionHz(roomDims) {
  const volume = Number(roomDims?.widthM) * Number(roomDims?.lengthM) * Number(roomDims?.heightM);
  return volume > 0 ? 2000 * Math.sqrt(0.4 / volume) : 120;
}

// ── Seat priority map ────────────────────────────────────────────────────

export function buildSeatPriorityMap(seatingPositions) {
  const map = new Map();
  (Array.isArray(seatingPositions) ? seatingPositions : []).forEach((seat) => {
    const id = String(seat.id || `${seat.x}-${seat.y}`);
    map.set(id, seat.priority === "secondary" ? "secondary" : "primary");
  });
  return map;
}

// ── Per-seat result extractor ─────────────────────────────────────────────

function extractPerSeatP19(perSeatP19Results, seatPriorityMap) {
  return (Array.isArray(perSeatP19Results) ? perSeatP19Results : []).map((seat) => {
    const variationDbRaw = Number(seat?.variationDbRaw);
    const wholeDbDeviation = Number.isFinite(variationDbRaw) ? Math.floor(Math.abs(variationDbRaw)) : null;
    const seatId = String(seat?.seatId || "");
    return {
      seatId,
      isPrimary: seatPriorityMap.get(seatId) === "primary",
      variationDbRaw: Number.isFinite(variationDbRaw) ? variationDbRaw : null,
      wholeDbDeviation,
      level: seat?.level ?? gradeP19FromRaw(variationDbRaw),
      worstFrequencyHz: seat?.worstFrequencyHz ?? null,
    };
  });
}

function extractPerSeatP20(perSeatP20Results, seatPriorityMap) {
  return (Array.isArray(perSeatP20Results) ? perSeatP20Results : []).map((seat) => {
    const variationDbRaw = Number(seat?.variationDbRaw);
    const wholeDbDeviation = Number.isFinite(variationDbRaw) ? Math.floor(Math.abs(variationDbRaw)) : null;
    const seatId = String(seat?.seatId || "");
    return {
      seatId,
      isPrimary: seatPriorityMap.get(seatId) === "primary",
      variationDbRaw: Number.isFinite(variationDbRaw) ? variationDbRaw : null,
      wholeDbDeviation,
      level: seat?.level ?? gradeP20FromRaw(variationDbRaw),
      worstFrequencyHz: seat?.worstFrequencyHz ?? null,
    };
  });
}

// ── Placement evaluation (P14-independent) ───────────────────────────────

/**
 * Evaluate a single Stage 1 finalist's P14-INDEPENDENT raw transfer.
 *
 * This runs ONLY the expensive modal simulation (simulateAuthoritativeBassResponse)
 * and builds the raw transfer curves. The result is cached under the placement
 * fingerprint and reused across all P14 target changes.
 *
 * @param {object} params
 * @param {object} params.finalist — Stage 1 finalist { id, familyId, sources: [{ xNorm, yNorm }] }
 * @param {object} params.roomDims — { widthM, lengthM, heightM }
 * @param {object} params.rspPosition — { x, y, z }
 * @param {Array} params.seatingPositions — [{ id, x, y, z, priority }]
 * @param {string} params.selectedSubModel — subwoofer model key
 * @param {number} params.amplifierPowerPerSubW — amplifier power per sub
 * @param {number} [params.subwooferBottomHeightM] — project subwoofer bottom height
 * @returns {object|null} Raw transfer data, or null on failure
 */
export function evaluateStage2Placement({
  finalist,
  roomDims,
  rspPosition,
  seatingPositions,
  selectedSubModel,
  amplifierPowerPerSubW,
  subwooferBottomHeightM,
  frontOrientation = null,
  rearOrientation = null,
}) {
  if (!finalist?.sources?.length || !roomDims?.widthM || !selectedSubModel) {
    return null;
  }

  const seatPriorityMap = buildSeatPriorityMap(seatingPositions);

  const canonicalRspPosition = {
    id: "rsp",
    x: Number(rspPosition.x),
    y: Number(rspPosition.y),
    z: Number.isFinite(Number(rspPosition.z)) ? Number(rspPosition.z) : 1.2,
    __isSyntheticRsp: true,
  };

  // Run simulation with ZERO tuning so per-source per-seat complex transfers
  // can be captured for later re-summation with any tuning variant.
  const sources = buildStage2Sources(finalist, roomDims, selectedSubModel, amplifierPowerPerSubW, subwooferBottomHeightM, canonicalRspPosition, true, frontOrientation, rearOrientation);

  // Validate the FULL cabinet volume is inside the room BEFORE acoustic
  // evaluation. A cabinet that cannot fit is a terminal physical rejection —
  // never an acoustic evaluation, never missing evidence, never a worker
  // exception. The boundary check uses the same wall buffer on every wall.
  const boundaryResults = sources.map((s) => validateCabinetBoundary({
    centre: { x: s.x, y: s.y },
    roomDims,
    cabinetWidthM: s.cabinetWidthM,
    cabinetDepthM: s.cabinetDepthM,
  }));
  const failedBoundary = boundaryResults.find((v) => !v.valid);
  if (failedBoundary) {
    return {
      finalistId: finalist.id,
      familyId: finalist.familyId,
      quantity: finalist.sources.length,
      coordinates: sources.map((s) => ({ x: s.x, y: s.y })),
      selectedProduct: normaliseModelKey(selectedSubModel),
      physicalRejection: {
        passed: false,
        reason: "cabinet-boundary-violation",
        violations: failedBoundary.violations,
      },
      terminal: true,
    };
  }

  // Validate that no two cabinets physically overlap BEFORE acoustic
  // evaluation. Overlapping cabinets (e.g. two 1.70 m wide horizontal subs
  // with centres closer than 1.70 m) are physically impossible — a terminal
  // rejection, never an acoustic evaluation. The check uses the resolved
  // cabinet extents (width, depth, height) and the cabinet-centre
  // coordinates; cabinets at different heights do not collide.
  const overlapResult = validateCabinetOverlap({ sources });
  if (!overlapResult.valid) {
    return {
      finalistId: finalist.id,
      familyId: finalist.familyId,
      quantity: finalist.sources.length,
      coordinates: sources.map((s) => ({ x: s.x, y: s.y })),
      selectedProduct: normaliseModelKey(selectedSubModel),
      physicalRejection: {
        passed: false,
        reason: "cabinet-overlap-violation",
        violations: overlapResult.violations,
      },
      terminal: true,
    };
  }

  const physics = buildStage2Physics();
  const simResult = simulateAuthoritativeBassResponse({
    roomDims,
    seatingPositions,
    rspPosition: canonicalRspPosition,
    sources,
    physics,
    qStrategyOverride: "ab_corrected",
    capturePerSourcePerSeat: true,
  });

  // Re-sum the per-source per-seat complex transfers with auto-align delays
  // to produce the placement-only response (mathematically identical to
  // running the simulation with auto-align tuning).
  const perSourcePerSeatComplexTransfers = simResult.perSourcePerSeatComplexTransfers || [];
  const seatIds = [canonicalRspPosition.id, ...(Array.isArray(seatingPositions) ? seatingPositions.map((s) => String(s.id || `${s.x}-${s.y}`)) : [])];
  const autoAlignTuning = sources.map((s) => ({ delayMs: s.autoAlignDelayMs || 0, gainDb: 0, polarity: 0 }));
  const placementSeatResponses = perSourcePerSeatComplexTransfers.length > 0
    ? resumWithTuning(perSourcePerSeatComplexTransfers, autoAlignTuning, seatIds)
    : simResult.seatResponses;

  const { rspRawCurve, perSeatRawCurves } = buildResponseCurves(placementSeatResponses);
  if (!rspRawCurve.length) return null;

  const perSeatRawCurvesWithPriority = perSeatRawCurves.map((seat) => ({
    ...seat,
    isPrimary: seatPriorityMap.get(String(seat.seatId)) === "primary",
  }));

  const usableLfHz = computeUsableLfHz(sources);
  const transitionHz = computeTransitionHz(roomDims);

  // Recommended coordinates are the EXACT cabinet centres the acoustic engine
  // evaluated — the sources already carry the resolved x/y from
  // resolveCabinetCentre. No post-evaluation shift: evaluated = recommended.
  const coordinates = sources.map((s) => ({ x: s.x, y: s.y }));

  return {
    finalistId: finalist.id,
    familyId: finalist.familyId,
    quantity: finalist.sources.length,
    coordinates,
    selectedProduct: normaliseModelKey(selectedSubModel),
    rspRawCurve,
    perSeatRawCurves: perSeatRawCurvesWithPriority,
    sources,
    usableLfHz,
    transitionHz,
    seatPriorityMap: Array.from(seatPriorityMap.entries()),
    // Per-source per-seat complex transfers with ZERO tuning, for re-summation
    // with delay-only / level+delay variants in the confirmation phase.
    perSourcePerSeatComplexTransfers,
    perSourceRspComplexTransfers: simResult.perSourceRspComplexTransfers,
    seatingPositions,
    rspPosition: canonicalRspPosition,
    // Auto-align tuning (placement-only) for reference
    autoAlignTuning,
    // Seat IDs in order (for re-summation)
    seatIds,
  };
}

// ── Confirmation evaluation (P14-dependent) ──────────────────────────────

/**
 * Evaluate the P14-DEPENDENT canonical confirmation using a cached raw transfer.
 *
 * This runs the EQ candidate pool, selection, and authority evaluation against
 * the selected P14 target. It does NOT re-run simulateAuthoritativeBassResponse —
 * the raw transfer is reused from the placement cache.
 *
 * @param {object} rawTransfer — Cached raw transfer from evaluateStage2Placement
 * @param {object} params — P14 target parameters
 * @param {string} params.p14TargetBasis — "minimum" | "recommended"
 * @param {number} params.p14TargetLevel — 1–4
 * @param {number} params.p14TargetDb — derived P14 target dB
 * @param {string} params.p18TargetBasis — "minimum" | "recommended"
 * @returns {object|null} Stage 2 finalist evaluation result, or null on failure
 */
export function evaluateStage2Confirmation(rawTransfer, {
  p14TargetBasis,
  p14TargetLevel,
  p14TargetDb,
  p18TargetBasis,
  correctabilityAssessment = null,
}) {
  const startedAt = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();

  if (!rawTransfer || !Number.isFinite(p14TargetDb)) return null;

  // A placement that failed the cabinet-boundary check carries a terminal
  // physical rejection. It is returned as a completed candidate outcome —
  // no P14/P18/P19/P20 is fabricated — so the run is not incomplete and no
  // evidence is reported as missing. The candidate validity authority
  // classifies this as a terminal physical rejection.
  if (rawTransfer.physicalRejection) {
    return {
      finalistId: rawTransfer.finalistId,
      familyId: rawTransfer.familyId,
      quantity: rawTransfer.quantity,
      coordinates: rawTransfer.coordinates,
      selectedProduct: rawTransfer.selectedProduct,
      physicalRejection: rawTransfer.physicalRejection,
      physicalValidation: {
        passed: false,
        reason: rawTransfer.physicalRejection.reason,
        violations: rawTransfer.physicalRejection.violations,
      },
      terminal: true,
      transitionHz: Number.isFinite(Number(rawTransfer?.transitionHz)) ? Number(rawTransfer.transitionHz) : null,
      p14TargetBasis,
      p14TargetLevel,
      p14TargetDb,
      runtimeMs: 0,
      algorithmVersion: "stage2-canonical-v2",
    };
  }

  const seatPriorityMap = new Map(rawTransfer.seatPriorityMap || []);
  const { rspRawCurve, perSeatRawCurves, sources, usableLfHz, transitionHz } = rawTransfer;

  if (!rspRawCurve?.length) return null;

  const pool = generateCanonicalCandidatePool({
    rawCurve: rspRawCurve,
    activeSubs: sources,
    usableLfHz,
    transitionHz,
    correctionEndHz: 200,
    perSeatRawCurves,
    selectedP14TargetDb: p14TargetDb,
    p14TargetBasis,
    p14TargetLevel,
    p18TargetBasis: p18TargetBasis || "minimum",
    perSourceComplexTransfers: rawTransfer.perSourceRspComplexTransfers || [],
    cancellationComplexTransfers: rawTransfer.cancellationComplexTransfers || null,
    responseBasis: rawTransfer.integrationTransfers ? "combined-lcr-sub" : "sub-only",
    crossover: rawTransfer.crossover || null,
    normalizedTransferFingerprint: null,
    calibrationFingerprint: null,
    correctabilityAssessment,
  });

  const selection = selectCandidateFromPool(pool);
  if (!selection?.selectedCandidate) return null;

  const canonicalResult = buildFinalOptimisedBassResponse({
    optimisationResult: selection,
    selectedLayout: sources,
  });
  if (!canonicalResult) return null;

  const authority = evaluateCanonicalBassAuthority({
    canonicalResult,
    activeSubs: sources,
    usableLfHz,
    p14TargetBasis,
    p18TargetBasis: p18TargetBasis || "minimum",
    requestedLevel: p14TargetLevel,
  });
  if (!authority) return null;

  const perSeatP19 = extractPerSeatP19(authority.perSeatP19Results, seatPriorityMap);
  const perSeatP20 = extractPerSeatP20(authority.perSeatP20Results, seatPriorityMap);

  const p14AchievedDb = authority.achievedP14Db;
  const p14ShortfallDb = Number.isFinite(p14AchievedDb) && Number.isFinite(p14TargetDb)
    ? Math.max(0, p14TargetDb - p14AchievedDb)
    : null;
  const p14HeadroomDb = authority.p14MarginDb;
  const achievedP18Hz = authority.achievedP18FrequencyHz;
  const assessmentStartHz = authority.assessmentStartHz;
  const assessmentEndHz = authority.assessmentEndHz;

  const p14Limited = !authority.requestedP14Pass;
  const p18Limited = !authority.requestedP18Pass || !Number.isFinite(achievedP18Hz) || achievedP18Hz === null;
  const limited = p14Limited || p18Limited;

  const endedAt = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();

  return {
    finalistId: rawTransfer.finalistId,
    familyId: rawTransfer.familyId,
    quantity: rawTransfer.quantity,
    coordinates: rawTransfer.coordinates,
    selectedProduct: rawTransfer.selectedProduct,
    // The room transition frequency is carried on the candidate result so the
    // confirmed-candidate assessability authority can decide whether a valid
    // P19/P20 assessment band exists (P18 F3 must sit BELOW the transition).
    // This is a propagated diagnostic value — it changes no acoustic maths.
    transitionHz: Number.isFinite(Number(rawTransfer?.transitionHz)) ? Number(rawTransfer.transitionHz) : null,
    p14TargetBasis,
    p14TargetLevel,
    p14TargetDb,
    p14AchievedDb,
    operatingOutputDb: canonicalResult.selectedOperatingOutputDb,
    requestedP14Pass: authority.requestedP14Pass,
    // PHYSICAL / OPERATING-POINT REJECTION: when the requested P14 operating
    // target cannot be achieved the canonical authority deliberately does NOT
    // evaluate P18/P19/P20. Carry the explicit reason so the downstream
    // candidate validator classifies this as a terminal candidate rejection
    // (P14 operating point not achieved), never as missing P18/P19/P20 evidence.
    p14NotAchievedReason: authority.requestedP14Pass === false
      ? (authority.p19NotEvaluatedReason || "p14-operating-point-not-achieved")
      : null,
    physicalValidation: selection.selectedCandidate.physicalValidation,
    timingVersion: STAGE2_CANONICAL_VERSION,
    p14AchievedLevel: authority.achievedP14Level ?? canonicalResult.achievedP14Level ?? null,
    p14ShortfallDb,
    p14HeadroomDb,
    achievedP18Hz,
    p18Qualification: authority.p18AchievedAuthority?.qualification ?? null,
    p18AchievedLevel: authority.achievedP18Level ?? canonicalResult.achievedP18Level ?? null,
    assessmentStartHz,
    assessmentEndHz,
    // Canonical headline P19/P20 — the SAME values displayed/reported as the
    // authoritative headline results. P19 = RSP raw deviation, P20 = worst-seat
    // raw deviation. Used by the authoritative finalist selection for Pareto
    // comparison. Do NOT use worst-primary-variation proxies for final selection.
    achievedP19VariationDb: authority.achievedP19VariationDb ?? null,
    achievedP20VariationDb: authority.achievedP20VariationDb ?? null,
    achievedP19Level: authority.achievedP19Level ?? null,
    achievedP20Level: authority.achievedP20Level ?? null,
    perSeatP19,
    perSeatP20,
    limited,
    p14Limited,
    p18Limited,
    canonicalAuthorityReceipt: {
      selectedCandidateId: selection.selectedCandidateId,
      filterBankSignature: selection.filterBankSignature,
      correctionCurveSignature: selection.correctionCurveSignature
        || selection.selectedCandidate?.correctionCurveSignature
        || null,
      postEqCurveSignature: selection.postEqCurveSignature,
      poolId: pool.poolId,
      productEngineeringVersion: STAGE2_PRODUCT_ENGINEERING_VERSION,
    },
    // Genuine post-EQ curves from the canonical result's
    // finalOptimisedBassResponse. Retained on the confirmation so downstream
    // consumers (coordinated-candidate evidence summariser, shared-cancellation
    // diagnostic) read the actual processed responses instead of reconstructing
    // from headline metrics or falling back to single-point worst frequencies.
    finalOptimisedBassResponse: canonicalResult ? {
      postEqRspCurve: Array.isArray(canonicalResult.postEqRspCurve) ? canonicalResult.postEqRspCurve : [],
      postEqPerSeatCurves: Array.isArray(canonicalResult.postEqPerSeatCurves) ? canonicalResult.postEqPerSeatCurves : [],
      eqFilterBank: Array.isArray(canonicalResult.eqFilterBank) ? canonicalResult.eqFilterBank : [],
    } : null,
    runtimeMs: Math.max(0, endedAt - startedAt),
    algorithmVersion: "stage2-canonical-v2",
  };
}

// ── Tuning-variant confirmation (delay-only, level+delay) ────────────────

/**
 * Evaluate a Stage 2 finalist with a specific tuning variant (delay-only or
 * level+delay). Re-sums the per-source per-seat complex transfers with the
 * variant's tuning, then runs the FULL canonical chain (EQ pool, P18, P19,
 * P20, grading). This is mathematically equivalent to re-simulating with the
 * variant's tuning but avoids re-running the modal simulation.
 *
 * @param {object} rawTransfer — Cached raw transfer with perSourcePerSeatComplexTransfers
 * @param {object} params — P14 target parameters + tuningVariant
 * @param {string} params.tuningVariant — "delay-only" | "level-delay"
 * @param {string} params.p14TargetBasis
 * @param {number} params.p14TargetLevel
 * @param {number} params.p14TargetDb
 * @param {string} params.p18TargetBasis
 * @returns {object|null} Stage 2 finalist evaluation result with tuningVariant tag
 */
export function evaluateStage2ConfirmationWithTuning(rawTransfer, {
  tuning,
  tuningVariant,
  provisionalElectronic = false,
  crossover = rawTransfer?.crossover,
  p14TargetBasis,
  p14TargetLevel,
  p14TargetDb,
  p18TargetBasis,
  correctabilityAssessment = null,
}) {
  if (!rawTransfer?.perSourcePerSeatComplexTransfers?.length) {
    // A physical-rejection rawTransfer carries no transfers by design. Delegate
    // to the base confirmation, which returns the terminal physical rejection
    // without fabricating any acoustic evidence, then tag the tuning variant.
    if (rawTransfer?.physicalRejection) {
      const base = evaluateStage2Confirmation(rawTransfer, {
        p14TargetBasis, p14TargetLevel, p14TargetDb, p18TargetBasis, correctabilityAssessment,
      });
      if (!base) return null;
      return {
        ...base,
        tuningVariant,
        appliedTuning: tuning || [],
        crossover: null,
        responseBasis: "sub-only",
      };
    }
    return null;
  }
  if (!Number.isFinite(p14TargetDb)) return null;

  const { sources, perSourcePerSeatComplexTransfers, seatIds, usableLfHz, transitionHz } = rawTransfer;
  if (!sources?.length) return null;

  // Use the provided tuning if available (from the main-thread search). This
  // avoids re-running the search in the worker and allows the store to pass
  // specific tuning finalists (best + second credible variant). If no tuning
  // is provided, fall back to searching (backward compatibility).
  let tuningToApply = tuning;
  let searchMeta = {};

  if (!tuningToApply) {
    const rspTransfers = perSourcePerSeatComplexTransfers.filter((t) => t.seatId === "rsp");
    const searchSources = sources.map((s) => ({ yNorm: s.yNorm ?? 0 }));
    let searchResult;
    if (tuningVariant === "delay-only") {
      searchResult = searchDelayOnly(rspTransfers, searchSources);
    } else if (tuningVariant === "level-delay") {
      searchResult = searchLevelAndDelay(rspTransfers, searchSources);
    } else {
      return null;
    }
    tuningToApply = searchResult.finalists[0]?.tuning
      || sources.map(() => ({ delayMs: 0, gainDb: 0, polarity: 0 }));
    searchMeta = {
      bestScore: searchResult.finalists[0]?.score ?? Infinity,
    };
  }

  // Re-sum all seats with the tuning
  const tunedSeatResponses = resumWithTuning(perSourcePerSeatComplexTransfers, tuningToApply, seatIds);
  const { rspRawCurve, perSeatRawCurves } = buildResponseCurves(tunedSeatResponses);
  if (!rspRawCurve.length) return null;

  const seatPriorityMap = new Map(rawTransfer.seatPriorityMap || []);
  const perSeatRawCurvesWithPriority = perSeatRawCurves.map((seat) => ({
    ...seat,
    isPrimary: seatPriorityMap.get(String(seat.seatId)) === "primary",
  }));

  // Build a tuned raw transfer for the canonical confirmation
  const combined = rawTransfer.integrationTransfers
    ? combineTunedResponse(rawTransfer, tuningToApply, crossover) : null;
  if (rawTransfer.integrationTransfers && !combined?.available) return null;
  const combinedCurves = combinedResponseCurves(combined, rawTransfer.seatPriorityMap);
  const tunedRawTransfer = {
    ...rawTransfer,
    rspRawCurve,
    perSeatRawCurves: perSeatRawCurvesWithPriority,
    ...(combinedCurves || {}),
    crossover,
    perSourceRspComplexTransfers: tuneComplexTransfers(rawTransfer.perSourceRspComplexTransfers, tuningToApply),
    // Override sources with the tuned delay/level
    sources: sources.map((s, i) => ({
      ...s,
      tuning: tuningToApply[i] || { delayMs: 0, gainDb: 0, polarity: 0 },
    })),
  };

  // Run the existing canonical confirmation chain
  const result = evaluateStage2Confirmation(tunedRawTransfer, {
    p14TargetBasis,
    p14TargetLevel,
    p14TargetDb,
    p18TargetBasis,
    correctabilityAssessment,
  });

  if (!result) return null;

  let localOutput;
  if (provisionalElectronic) {
    // Re-sum the real cabinet transfers at equal drive, without automatic
    // delays. Product headroom is assessed independently of this local guard.
    const neutral = buildResponseCurves(resumWithTuning(perSourcePerSeatComplexTransfers,
      sources.map(() => ({delayMs:0,gainDb:0,polarity:1,phaseControlDeg:0})),seatIds));
    const anchorDb = deriveResponseAnchoredTarget({rawCurve:neutral.rspRawCurve,startHz:20,endHz:200});
    const baseline = neutral.perSeatRawCurves.map(s=>({...s,
      isPrimary:seatPriorityMap.get(String(s.seatId))==='primary'}));
    const check = assessLocalOutput(baseline, perSeatRawCurvesWithPriority, anchorDb, rawTransfer.seatingPositions?.length ?? 0);
    localOutput = {...check, headroomDb:result.p14HeadroomDb,
      eligible:check.passed && result.requestedP14Pass === true &&
        Number.isFinite(result.p14HeadroomDb) && result.p14HeadroomDb >= 0};
  }
  // Tag the result with the tuning variant and per-source tuning
  return {
    ...result,
    tuningVariant,
    tuningSearch: searchMeta,
    ...(localOutput ? {localOutput} : {}),
    appliedTuning: tuningToApply,
    crossover: combined?.available ? crossover : null,
    responseBasis: combined?.available ? "combined-lcr-sub" : "sub-only",
  };
}

// ── Legacy combined evaluation (backward compatibility) ───────────────────

/**
 * Evaluate a single Stage 1 finalist through the full canonical bass authority
 * pipeline at the selected P14 target. Combines placement + confirmation.
 * Prefer evaluateStage2Placement + evaluateStage2Confirmation for caching.
 */
export function evaluateStage2Finalist({
  finalist,
  roomDims,
  rspPosition,
  seatingPositions,
  selectedSubModel,
  amplifierPowerPerSubW,
  p14TargetBasis,
  p14TargetLevel,
  p14TargetDb,
  p18TargetBasis,
  subwooferBottomHeightM,
}) {
  if (!finalist?.sources?.length || !roomDims?.widthM || !selectedSubModel || !Number.isFinite(p14TargetDb)) {
    return null;
  }

  const rawTransfer = evaluateStage2Placement({
    finalist,
    roomDims,
    rspPosition,
    seatingPositions,
    selectedSubModel,
    amplifierPowerPerSubW,
    subwooferBottomHeightM,
  });
  if (!rawTransfer) return null;

  return evaluateStage2Confirmation(rawTransfer, {
    p14TargetBasis,
    p14TargetLevel,
    p14TargetDb,
    p18TargetBasis,
  });
}
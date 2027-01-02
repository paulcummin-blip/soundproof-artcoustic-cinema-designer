// bassAnalysisFingerprints.js — Phase 1B: Deterministic bass analysis fingerprints.
//
// Three pure, synchronous, browser/worker-safe fingerprint helpers:
//   computeGeometryFingerprint(inputs)    — physical room/listener/source geometry
//   computeProductFingerprint(inputs)     — geometry + subwoofer model/capability/output
//   computeCalibrationFingerprint(inputs) — product + house curve/EQ limits/assessment band
//
// Design rules:
//   - Deterministic: stable canonical serialization (sorted keys) + FNV-1a hash.
//   - Independent of JavaScript object key insertion order.
//   - Numeric inputs are rounded to absorb harmless floating-point noise.
//   - No external dependencies. No raw JSON.stringify without sorted keys.
//   - Every result carries a version prefix: "geo:v1:hash", "prod:v1:hash", "cal:v1:hash".
//   - NaN, Infinity, and non-serializable values are coerced to null before hashing.

// v8: Room-physics / design-objective decoupling. The geometry fingerprint
// now gates the authoritative room-response worker (room-physics cache key),
// while the calibration fingerprint gates the optimiser. Bumping from 7 to 8
// invalidates all old caches (optimiser LRU, P14 target cache, completed bass
// authority) in one shot so no stale entries from the old coupling survive.
export const FINGERPRINT_VERSION = 8;

// ---------------------------------------------------------------------------
// 1. Stable serialization primitives
// ---------------------------------------------------------------------------

// Rounds to `decimals` places to absorb floating-point noise. Returns null
// for non-finite values so NaN/Infinity never enter the canonical form.
function num(v, decimals = 6) {
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  const factor = Math.pow(10, decimals);
  return Math.round(n * factor) / factor;
}

// Recursively serializes a value with sorted object keys, producing a
// deterministic string independent of key insertion order. Non-finite
// numbers become "null"; functions/undefined become "null".
function stableStringify(value) {
  if (value === null || value === undefined) return "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "null";
  if (typeof value === "string") return JSON.stringify(value);
  if (Array.isArray(value)) {
    return "[" + value.map(stableStringify).join(",") + "]";
  }
  if (typeof value === "object") {
    const keys = Object.keys(value).sort();
    const parts = keys.map((k) => JSON.stringify(k) + ":" + stableStringify(value[k]));
    return "{" + parts.join(",") + "}";
  }
  // functions, symbols, etc.
  return "null";
}

// FNV-1a 32-bit hash with configurable offset basis (seed). No external
// dependencies. Works in browser and worker. Two independently seeded 32-bit
// hashes are combined into a 16-character hexadecimal result (64-bit).
function fnv1a32Seeded(str, offsetBasis) {
  let hash = offsetBasis;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

// 64-bit fingerprint: two independently seeded FNV-1a 32-bit hashes combined.
// Seed A = standard FNV-1a offset basis (0x811c9dc5).
// Seed B = independent offset basis (0x40007a67) — different seed, same prime.
// Produces a 16-character hex string. Deterministic, synchronous, no deps.
function fingerprint64(canonical) {
  const str = stableStringify(canonical);
  const hashA = fnv1a32Seeded(str, 0x811c9dc5);
  const hashB = fnv1a32Seeded(str, 0x40007a67);
  return hashA + hashB;
}

function fingerprint(canonical, prefix) {
  return `${prefix}:v${FINGERPRINT_VERSION}:${fingerprint64(canonical)}`;
}

// ---------------------------------------------------------------------------
// 2. Shared normalizers
// ---------------------------------------------------------------------------

// Sort an array by stable `id` so array order does not affect the fingerprint
// when IDs identify the same physical items.
function sortById(arr) {
  return arr.slice().sort((a, b) => {
    const aId = a.id || "";
    const bId = b.id || "";
    if (aId < bId) return -1;
    if (aId > bId) return 1;
    return 0;
  });
}

// Geometry-only source fields: position, height, orientation, relative tuning. NO model.
function normalizeSourceGeometry(s) {
  const phaseControlDeg = num(s?.tuning?.phaseControlDeg ?? s?.tuning?.phaseAdjust, 3);
  const rotationDeg = num(s?.rotationDeg ?? s?.rotation_deg ?? s?.rotation, 3);
  return {
    id: s?.id || null,
    x: num(s?.x),
    y: num(s?.y),
    z: num(s?.z),
    // rotationDeg is a bass-relevant geometry field — a subwoofer orientation
    // change must invalidate per-seat P19/P20 results. Included even when 0
    // so the fingerprint captures the full physical identity.
    rotationDeg,
    gainDb: num(s?.tuning?.gainDb),
    delayMs: num(s?.tuning?.delayMs, 3),
    polarity: s?.tuning?.polarity ?? 0,
    // Preserve every existing zero-phase fingerprint/cache identity. A
    // non-zero all-pass setting becomes part of the calibration identity.
    ...(phaseControlDeg ? { phaseControlDeg } : {}),
  };
}

function normalizeSeat(s) {
  return {
    id: s?.id || `${num(s?.x)}-${num(s?.y)}`,
    x: num(s?.x),
    y: num(s?.y),
    z: num(s?.z),
  };
}

// Accept either `sources` (new) or `subsForSimulation` (legacy alias).
function resolveSources(inputs) {
  if (Array.isArray(inputs.sources)) return inputs.sources;
  if (Array.isArray(inputs.subsForSimulation)) return inputs.subsForSimulation;
  return [];
}

// ---------------------------------------------------------------------------
// 3. Geometry fingerprint
// ---------------------------------------------------------------------------

// Every input that physically changes normalized room response. Excludes:
//   subwoofer product/model, product capability, requested SPL/output,
//   priority mode, graph smoothing/scale, overlay/diagnostics visibility,
//   and open/closed panel state.
// The exact canonical object hashed by computeGeometryFingerprint. Extracted
// so bassIdentityDiagnostics can capture the SAME normalized object that is
// actually hashed — never a second approximate identity. Pure, no mutation.
export function buildGeometryCanonical(inputs) {
  const i = inputs || {};
  const sources = sortById(resolveSources(i).map(normalizeSourceGeometry));
  const seats = sortById((Array.isArray(i.seatingPositions) ? i.seatingPositions : []).map(normalizeSeat));
  return {
    room: {
      w: num(i.roomDims?.widthM),
      l: num(i.roomDims?.lengthM),
      h: num(i.roomDims?.heightM),
    },
    rsp: i.rspPosition
      ? { x: num(i.rspPosition.x), y: num(i.rspPosition.y), z: num(i.rspPosition.z), designatedRspSeatId: i.rspPosition.designatedRspSeatId ?? null }
      : null,
    sources,
    sourceCount: sources.length,
    seats,
    absorption: {
      front: num(i.surfaceAbsorption?.front, 4),
      back: num(i.surfaceAbsorption?.back, 4),
      left: num(i.surfaceAbsorption?.left, 4),
      right: num(i.surfaceAbsorption?.right, 4),
      ceiling: num(i.surfaceAbsorption?.ceiling, 4),
      floor: num(i.surfaceAbsorption?.floor, 4),
    },
    roomDamping: num(i.roomDamping, 2),
    axialQ: num(i.axialQ, 3),
    modalSourceReferenceMode: i.modalSourceReferenceMode || null,
    modalGainScalar: num(i.modalGainScalar, 4),
    modalDistanceBlend: num(i.modalDistanceBlend, 4),
    modalStorageMode: i.modalStorageMode || null,
    propagationPhaseScale: num(i.propagationPhaseScale, 4),
    enableRewCoreReflections: !!i.enableRewCoreReflections,
    rewSourceCurveMode: i.rewSourceCurveMode || null,
    qStrategy: i.qStrategy || null,
    rewModalBandwidthScale: num(i.rewModalBandwidthScale, 4),
    disableReflectionPhaseJitter: !!i.disableReflectionPhaseJitter,
    disableReflectionCoherenceWeight: !!i.disableReflectionCoherenceWeight,
    disableLateField: !!i.disableLateField,
    disableModalPropagationPhase: !!i.disableModalPropagationPhase,
    mute68HzAxialMode: !!i.mute68HzAxialMode,
    debugDisableModalContribution: !!i.debugDisableModalContribution,
    rewParityFieldMode: i.rewParityFieldMode || null,
    abApplyModeMultiplicity: i.abApplyModeMultiplicity !== false,
    roomIsSealed: i.roomIsSealed !== false,
    abMidbandQScale: num(i.abMidbandQScale, 4),
    abGlobalQScale: num(i.abGlobalQScale, 4),
    modeGenerationFMaxHz: num(i.modeGenerationFMaxHz, 2),
    overrideConstantAxialQ: !!i.overrideConstantAxialQ,
    overrideAbsorptionAxialQ: !!i.overrideAbsorptionAxialQ,
    debugMode200Multiplier: num(i.debugMode200Multiplier, 4),
    debugModalPhaseConvention: i.debugModalPhaseConvention || null,
    reflectionGainScale: num(i.reflectionGainScale, 4),
    debugModalHSign: i.debugModalHSign || null,
    rewParityModalMagnitudeScale: num(i.rewParityModalMagnitudeScale, 4),
    modalCoherenceMode: i.modalCoherenceMode || null,
    highOrderAxialScale: num(i.highOrderAxialScale, 4),
  };
}

export function computeGeometryFingerprint(inputs) {
  return fingerprint(buildGeometryCanonical(inputs), "geo");
}

// ---------------------------------------------------------------------------
// 3b. Normalized-transfer fingerprint (Phase 2B)
// ---------------------------------------------------------------------------

// Product-independent fingerprint for the normalized room-transfer engine.
// Identical to computeGeometryFingerprint except:
//   - Sources are sorted by physical position (x, y, z), not by model-derived
//     ID. Swapping SUB2-12 for SUB3-12 without moving anything produces the
//     same fingerprint and queues no normalized worker job.
//   - Source normalization excludes the `id` field entirely.
//   - `rewSourceCurveMode` is fixed to "normalized_room_transfer" (the
//     engine always uses the flat 94 dB source).
//   - Prefix is "nrt" (normalized room transfer).
//
// Includes: room dims, RSP/seat coords, source coords, source quantity,
//   placement, relative gain/delay/polarity, and all relevant room-physics
//   settings.
// Excludes: model key, product curve, product capability, product-derived
//   source IDs, requested SPL, EQ settings, priority mode, graph smoothing
//   and display controls.

function sortSourcesByPosition(arr) {
  return arr.slice().sort((a, b) => {
    const ax = a.x ?? 0, bx = b.x ?? 0;
    if (ax !== bx) return ax - bx;
    const ay = a.y ?? 0, by = b.y ?? 0;
    if (ay !== by) return ay - by;
    const az = a.z ?? 0, bz = b.z ?? 0;
    return az - bz;
  });
}

function normalizeSourceGeometryNoId(s) {
  const phaseControlDeg = num(s?.tuning?.phaseControlDeg ?? s?.tuning?.phaseAdjust, 3);
  const rotationDeg = num(s?.rotationDeg ?? s?.rotation_deg ?? s?.rotation, 3);
  return {
    x: num(s?.x),
    y: num(s?.y),
    z: num(s?.z),
    placement: s?.placement || null,
    rotationDeg,
    gainDb: num(s?.tuning?.gainDb),
    delayMs: num(s?.tuning?.delayMs, 3),
    polarity: s?.tuning?.polarity ?? 0,
    ...(phaseControlDeg ? { phaseControlDeg } : {}),
  };
}

export function computeNormalizedTransferFingerprint(inputs) {
  const i = inputs || {};

  const sources = sortSourcesByPosition(resolveSources(i).map(normalizeSourceGeometryNoId));
  const seats = sortById((Array.isArray(i.seatingPositions) ? i.seatingPositions : []).map(normalizeSeat));

  const canonical = {
    room: {
      w: num(i.roomDims?.widthM),
      l: num(i.roomDims?.lengthM),
      h: num(i.roomDims?.heightM),
    },
    rsp: i.rspPosition
      ? { x: num(i.rspPosition.x), y: num(i.rspPosition.y), z: num(i.rspPosition.z), designatedRspSeatId: i.rspPosition.designatedRspSeatId ?? null }
      : null,
    sources,
    sourceCount: sources.length,
    seats,
    absorption: {
      front: num(i.surfaceAbsorption?.front, 4),
      back: num(i.surfaceAbsorption?.back, 4),
      left: num(i.surfaceAbsorption?.left, 4),
      right: num(i.surfaceAbsorption?.right, 4),
      ceiling: num(i.surfaceAbsorption?.ceiling, 4),
      floor: num(i.surfaceAbsorption?.floor, 4),
    },
    roomDamping: num(i.roomDamping, 2),
    axialQ: num(i.axialQ, 3),
    modalSourceReferenceMode: i.modalSourceReferenceMode || null,
    modalGainScalar: num(i.modalGainScalar, 4),
    modalDistanceBlend: num(i.modalDistanceBlend, 4),
    modalStorageMode: i.modalStorageMode || null,
    propagationPhaseScale: num(i.propagationPhaseScale, 4),
    enableRewCoreReflections: !!i.enableRewCoreReflections,
    rewSourceCurveMode: "normalized_room_transfer",
    qStrategy: i.qStrategy || null,
    rewModalBandwidthScale: num(i.rewModalBandwidthScale, 4),
    disableReflectionPhaseJitter: !!i.disableReflectionPhaseJitter,
    disableReflectionCoherenceWeight: !!i.disableReflectionCoherenceWeight,
    disableLateField: !!i.disableLateField,
    disableModalPropagationPhase: !!i.disableModalPropagationPhase,
    mute68HzAxialMode: !!i.mute68HzAxialMode,
    debugDisableModalContribution: !!i.debugDisableModalContribution,
    rewParityFieldMode: i.rewParityFieldMode || null,
    abApplyModeMultiplicity: i.abApplyModeMultiplicity !== false,
    roomIsSealed: i.roomIsSealed !== false,
    abMidbandQScale: num(i.abMidbandQScale, 4),
    abGlobalQScale: num(i.abGlobalQScale, 4),
    modeGenerationFMaxHz: num(i.modeGenerationFMaxHz, 2),
    overrideConstantAxialQ: !!i.overrideConstantAxialQ,
    overrideAbsorptionAxialQ: !!i.overrideAbsorptionAxialQ,
    debugMode200Multiplier: num(i.debugMode200Multiplier, 4),
    debugModalPhaseConvention: i.debugModalPhaseConvention || null,
    reflectionGainScale: num(i.reflectionGainScale, 4),
    debugModalHSign: i.debugModalHSign || null,
    rewParityModalMagnitudeScale: num(i.rewParityModalMagnitudeScale, 4),
    modalCoherenceMode: i.modalCoherenceMode || null,
    highOrderAxialScale: num(i.highOrderAxialScale, 4),
  };

  return fingerprint(canonical, "nrt");
}

// ---------------------------------------------------------------------------
// 4. Product fingerprint
// ---------------------------------------------------------------------------

// Geometry fingerprint + subwoofer model(s), quantity, and product-specific
// capability/tuning inputs. Excludes requested intent, priority mode,
// graph display settings, and diagnostics visibility.
// The exact canonical object hashed by computeProductFingerprint.
export function buildProductCanonical(inputs) {
  const i = inputs || {};
  const geometryFp = computeGeometryFingerprint(i);
  const rawSources = resolveSources(i);
  const models = rawSources
    .map((s) => s?.modelKey || null)
    .filter((m) => m != null)
    .sort();
  return {
    geometry: geometryFp,
    models,
    quantity: rawSources.length,
    splConfig: {
      globalPowerW: num(i.splConfig?.globalPowerW, 1),
      globalEqHeadroomDb: num(i.splConfig?.globalEqHeadroomDb, 2),
      radiationMode: i.splConfig?.radiationMode || "half_space",
    },
    productDataVersion: i.productDataVersion ?? null,
    productCapabilities: i.productCapabilities ?? null,
  };
}

export function computeProductFingerprint(inputs) {
  return fingerprint(buildProductCanonical(inputs), "prod");
}

// ---------------------------------------------------------------------------
// 5. House-curve fingerprint
// ---------------------------------------------------------------------------

// Hash the actual house-curve points (frequency + offsetDb pairs) so the
// fingerprint truthfully identifies the live curve definition. A version
// label alone does not guarantee the points haven't changed.
export function computeHouseCurveFingerprint(houseCurvePoints) {
  const points = Array.isArray(houseCurvePoints) ? houseCurvePoints : [];
  const canonical = points.map((p) => ({
    f: num(p?.frequency ?? p?.f, 3),
    db: num(p?.offsetDb ?? p?.db ?? p?.spl, 4),
  }));
  return fingerprint({ points: canonical }, "hcurve");
}

// ---------------------------------------------------------------------------
// 6. Calibration fingerprint
// ---------------------------------------------------------------------------

// Product fingerprint + house-curve fingerprint, EQ cut/boost constraints
// (from the active fit profile config), assessment start/end frequencies,
// active fitting profiles, usable LF limit and explicit listening-seat priorities.
// Excludes selected intent, priority mode, graph smoothing/
// scale, and diagnostics visibility.
//
// Phase 2A: Uses live values from the selected candidate when available.
// Falls back to current requested configuration when no candidate exists.
// The exact canonical object hashed by computeCalibrationFingerprint.
export function buildCalibrationCanonical(inputs) {
  const i = inputs || {};
  const productFp = computeProductFingerprint(i);
  const canonical = {
    product: productFp,
    bassGradingPolicy: "whole-db-floor-inclusive-v2",
    sharedPrediction: "shared-seat-eq-selector-v2",
    seatPriorities: sortById((Array.isArray(i.seatingPositions) ? i.seatingPositions : []).map((seat) => ({
      id: normalizeSeat(seat).id,
      priority: seat?.priority === "secondary" ? "secondary" : "primary",
    }))),
    houseCurveFingerprint: i.houseCurveFingerprint || null,
    eqConstraints: {
      maxBoostDb: num(i.eqConstraints?.maxBoostDb, 2),
      maxCutDb: num(i.eqConstraints?.maxCutDb, 2),
      maxPerFilterBoostDb: num(i.eqConstraints?.maxPerFilterBoostDb, 2),
      maxPerFilterCutDb: num(i.eqConstraints?.maxPerFilterCutDb, 2),
    },
    assessmentStartHz: num(i.assessmentStartHz, 3),
    assessmentEndHz: num(i.assessmentEndHz, 3),
    optimisationTransitionHz: num(i.optimisationTransitionHz, 3),
    activeFitProfile: i.activeFitProfile || null,
    usableLfHz: num(i.usableLfHz, 3),
    // P14 is the calculation target and therefore part of result identity.
    // P18 Minimum/Recommended is a grading view over the achieved extension;
    // it must not invalidate or rerun the acoustic calculation.
    p14Identity: {
      selectedP14TargetDb: num(i.selectedP14TargetDb, 2),
      p14TargetBasis: i.p14TargetBasis || null,
      p14TargetLevel: i.p14TargetLevel ?? null,
    },
    // Phase 2A: The sorted set of fit profiles the optimiser actually
    // evaluates, with their real named constraints (id, max aggregate boost,
    // max cut) derived from DESIGN_EQ_FIT_PROFILES. A change to any profile
    // definition invalidates the calibration fingerprint.
    evaluatedProfiles: Array.isArray(i.evaluatedProfiles)
      ? i.evaluatedProfiles.map((p) => ({
          id: p?.id || null,
          maximumAggregateBoostDb: num(p?.maximumAggregateBoostDb, 2),
          maximumCutDb: num(p?.maximumCutDb, 2),
        })).sort((a, b) => {
          const aId = a.id || "";
          const bId = b.id || "";
          if (aId < bId) return -1;
          if (aId > bId) return 1;
          return 0;
        })
      : null,
  };

  if (i.combinedResponseIdentity) canonical.combinedResponse = i.combinedResponseIdentity;
  return canonical;
}

export function computeCalibrationFingerprint(inputs) {
  return fingerprint(buildCalibrationCanonical(inputs), "cal");
}

// ---------------------------------------------------------------------------
// 7. Validation helper (for fixtures and future consumers)
// ---------------------------------------------------------------------------

// Returns true if a fingerprint string is well-formed: non-empty string with
// a version prefix and a 16-character hex hash suffix (64-bit). Does not decode
// the hash. Accepts 8-char (legacy 32-bit) hashes for backward compatibility
// with Phase 1B fixture test strings.
export function isValidFingerprint(fp) {
  if (typeof fp !== "string" || fp.length === 0) return false;
  const parts = fp.split(":");
  if (parts.length < 3) return false;
  if (!["geo", "prod", "cal", "hcurve", "nrt"].includes(parts[0])) return false;
  if (!parts[1].startsWith("v")) return false;
  const hash = parts[parts.length - 1];
  if (!/^[0-9a-f]+$/.test(hash)) return false;
  // Accept 16-char (64-bit) or 8-char (legacy 32-bit) hashes.
  if (hash.length !== 16 && hash.length !== 8) return false;
  return true;
}

// ---------------------------------------------------------------------------
// 8. Canonical identity diagnostics (observability — no behaviour change)
// ---------------------------------------------------------------------------
// Returns the EXACT canonical objects hashed by the three fingerprint helpers,
// plus the fingerprints themselves. Used ONLY by bassIdentityDiagnostics for
// before/after identity comparison. Never called from the hot fingerprint
// useMemo — only at capture points (publication, reopen). Does not mutate the
// inputs and adds no timestamps, session ids or diagnostic ids to the identity.
export function buildCanonicalBassIdentity(inputs, fingerprints = null) {
  const geometry = buildGeometryCanonical(inputs);
  const product = buildProductCanonical(inputs);
  const calibration = buildCalibrationCanonical(inputs);
  return {
    geometry,
    product,
    calibration,
    fingerprints: fingerprints || {
      geometry: fingerprint(geometry, "geo"),
      product: fingerprint(product, "prod"),
      calibration: fingerprint(calibration, "cal"),
    },
  };
}

// Per-top-level-field stable-stringify of each canonical, so a diff can localize
// to one top-level field without walking the full tree. Uses the SAME
// stableStringify as the hash, so identical values produce identical digests.
export function buildCanonicalFieldDigests(canonicalIdentity) {
  const build = (obj) => {
    if (!obj || typeof obj !== "object") return {};
    const out = {};
    for (const key of Object.keys(obj)) out[key] = stableStringify(obj[key]);
    return out;
  };
  return {
    geometry: build(canonicalIdentity?.geometry),
    product: build(canonicalIdentity?.product),
    calibration: build(canonicalIdentity?.calibration),
  };
}
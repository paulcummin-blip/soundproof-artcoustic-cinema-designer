// alternativeDesignContext.js — builds the exact design identity an alternative
// subwoofer model WOULD have, from the live design, without changing the design.
//
// Only the model (and what derives from it: capability, usable LF, amplifier
// authority, requested-profile limits) differs. Room, seats, RSP, positions,
// tuning and physics are the live design's own, so the resulting fingerprints
// equal what the app computes if the designer later selects that model with the
// positions unchanged. If selecting the model changes anything else (for example
// a cabinet height), the identities differ and the prepared result is simply
// never matched: it can only ever be reused for an exactly equal design.

import { MODELS, normaliseModelKey, canonicalProductId } from "@/components/models/speakers/registry";
import { resolveSubwooferBassCapability } from "@/components/utils/speakerModelResolver";
import { getPerSubwooferAmplifierAuthority } from "@/components/utils/subwooferCapability";
import { deriveRequestedCalibrationConfig } from "../requestedCalibrationConfig";
import { computeGeometryFingerprint, computeProductFingerprint, computeCalibrationFingerprint } from "../bassAnalysisFingerprints";
import { computeBaseDesignFingerprint } from "../p14TargetDefinitions";

/** Relevant-model candidates from the registry (subwoofers only). */
export function listSubwooferCandidates() {
  return MODELS.filter((model) => model.category === "SUBWOOFERS").map((model) => ({
    key: model.label,
    widthMm: model.widthMm,
    depthMm: model.depthMm,
    continuousSplDb: model.approvedContinuousSplAt1mDb ?? model.max_spl_cont_db_1m_halfspace,
  }));
}

export function currentSubwooferModelKeys(sources) {
  return (Array.isArray(sources) ? sources : []).map((source) => String(source?.modelKey || "").toLowerCase()).filter(Boolean);
}

/**
 * @param {object} live  { sources, fingerprintInputs, payload, splConfig, optimisationTransitionHz,
 *                         physics, qStrategy, roomDims, seatingPositions, rspPosition }
 * @returns {object|null} designContext-compatible object plus alt identity, or null when not derivable
 */
export function buildAlternativeDesignContext(live, modelKey) {
  const { sources, fingerprintInputs, splConfig, optimisationTransitionHz } = live || {};
  if (!Array.isArray(sources) || !sources.length || !fingerprintInputs || !modelKey) return null;
  const canonicalKey = canonicalProductId(modelKey);
  const model = MODELS.find((item) => item.key === normaliseModelKey(canonicalKey));
  if (!model) return null;
  const amplifierPowerPerSubW = Number(sources[0]?.subwooferAmplifierPowerW);
  const altSources = sources.map((source) => ({
    ...source,
    modelKey: canonicalKey,
    bassCapability: resolveSubwooferBassCapability(canonicalKey),
  }));
  const productCapabilities = altSources.map(() => ({
    modelKey: model.key, bassCapability: model.bassCapability ?? null, response: model.frequency_response_curve,
    usableLfHz: model.approvedUsableLfHzMinus6dB, continuousSplDb: model.approvedContinuousSplAt1mDb,
    continuousSpl30HzDb: model.approvedContinuousSplAt30HzDb, peakSplDb: model.approvedPeakSplDb,
    maxPowerW: model.max_power, amplifierPowerPerSubW,
  }));
  const usable = [model.approvedUsableLfHzMinus6dB].filter(Number.isFinite);
  const designEqSystemLimits = {
    activeSubs: altSources,
    usableLfHz: usable.length ? Math.max(...usable) : null,
    amplifierAuthority: getPerSubwooferAmplifierAuthority(altSources, amplifierPowerPerSubW),
  };
  const requested = deriveRequestedCalibrationConfig({ splConfig, optimisationTransitionHz, designEqSystemLimits });
  const altInputs = {
    ...fingerprintInputs,
    sources: altSources,
    usableLfHz: designEqSystemLimits.usableLfHz,
    evaluatedProfiles: requested.evaluatedProfiles,
    productCapabilities,
    selectedP14TargetDb: requested.selectedP14TargetDb,
    p14TargetBasis: requested.p14TargetBasis,
    p14TargetLevel: requested.requestedLevel,
    selectedP14RequiredExtensionHz: requested.selectedP14RequiredExtensionHz,
    p18TargetBasis: requested.p18TargetBasis,
    selectedP18RequiredExtensionHz: requested.selectedP18RequiredExtensionHz,
  };
  const fingerprints = {
    geometry: computeGeometryFingerprint(altInputs),
    product: computeProductFingerprint(altInputs),
    calibration: computeCalibrationFingerprint(altInputs),
    baseDesign: computeBaseDesignFingerprint(altInputs),
  };
  return {
    modelKey: canonicalKey, altSources, designEqSystemLimits, requested,
    fingerprintInputs: altInputs, fingerprints,
    baseDesignFingerprint: fingerprints.baseDesign,
  };
}
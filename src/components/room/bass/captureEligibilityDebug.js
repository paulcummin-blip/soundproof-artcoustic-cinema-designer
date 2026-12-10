// captureEligibilityDebug.js — diagnostic snapshot of why a cached contract is
// (or is not) capture-eligible. Presentation/diagnostic only; no decision here.
import { isAuthoritativeBassContract } from "./completedBassResultStore";
import { isValidLimitedP14Contract } from "./p14LimitedTargetAuthority";

export function buildCaptureEligibilityDebug({
  visibleCachedContract: v, cacheKey, baseDesignFingerprint, calculationInProgress, manualAnalysisRequest,
  placementPreviewActive, publishedContractIsStale, publishedBaseDesign, completedBassAuthority: a,
  cachedContractCaptureEligible, captureEligible,
}) {
  const resultFp = v?.job?.resultFingerprint || null;
  const baseDesign = v?.fingerprints?.baseDesign || null;
  return {
    visibleCachedContractExists: !!v,
    visibleCachedContractAuthoritative: !!v && isAuthoritativeBassContract(v),
    visibleCachedContractLimited: !!v && isValidLimitedP14Contract(v),
    visibleCachedContractResultFingerprint: resultFp,
    cacheKey: cacheKey || null,
    resultFingerprintMatchesCacheKey: !!resultFp && !!cacheKey && resultFp === cacheKey,
    visibleCachedContractBaseDesign: baseDesign,
    baseDesignFingerprint: baseDesignFingerprint || null,
    baseDesignMatches: !!baseDesign && !!baseDesignFingerprint && baseDesign === baseDesignFingerprint,
    calculationInProgress: !!calculationInProgress,
    manualAnalysisRequest: !!manualAnalysisRequest,
    placementPreviewActive: !!placementPreviewActive,
    publishedContractIsStale: !!publishedContractIsStale,
    publishedBaseDesign: publishedBaseDesign || null,
    completedBassAuthorityAuthoritative: !!a?.authoritative,
    completedBassAuthorityStatus: a?.authorityStatus || null,
    completedBassAuthorityCurrentFingerprint: a?.currentFingerprint || null,
    completedBassAuthorityContractResultFingerprint: a?.contract?.job?.resultFingerprint || null,
    cachedContractCaptureEligible: !!cachedContractCaptureEligible,
    captureEligible: !!captureEligible,
  };
}
// useBassAuthorityReconciliation.js
// ---------------------------------
// The missing restore step, as one hook: rebuild the bass identity from the
// FULLY HYDRATED design and reconcile it against the saved contracts.
//
// Why this exists
// ---------------
// A persisted bass authority row carries a current_fingerprint written by a
// previous session. Nothing on the restore path ever recomputed that identity
// from the design actually being opened, so a key produced from unsettled inputs
// — before the room, reference listening position, subwoofer instances, resolved
// subwoofer capability, usable LF limit, transition frequency or P14 target had
// resolved — was restored verbatim as "out of date" on every open, even when a
// valid saved contract for the real design sat in the same cache record (the P14
// target bank).
//
// This hook owns:
//   · the identity-readiness gate  — no identity is produced, compared or
//     persisted until every identity input is genuinely resolved;
//   · the reconciliation effect    — compare the rebuilt identity against the
//     saved contracts and, on a match, promote the saved contract to CURRENT;
//   · the async identity guard     — re-verify the identity immediately before a
//     match is promoted, so a contract is never promoted from an identity that
//     moved while the cache record was being read.
//
// Eligibility is "every identity input is resolved and a key can be built from
// them". There is deliberately NO "observed across two renders" latch: a React
// effect re-runs only when its dependencies change, so a latch that waits for a
// second execution after the identity settles can never close — which made
// reconciliation permanently unreachable. The safety the latch was meant to
// provide is enforced by the async identity guard instead.
//
// It never calculates, regrades or recomputes anything, and it changes no
// acoustics: a match uses the saved contract exactly as stored.

import { useEffect, useMemo, useRef } from "react";
import { safeConsole } from "@/components/utils/safeConsole";
import {
  buildBassIdentity,
  buildFingerprintInputDigest,
  describeFingerprintDifferences,
  isBassIdentityReady,
} from "./bassIdentityReconciliation";
import {
  getFingerprintInputDigest,
  setFingerprintInputDigest,
} from "./p14TargetCache";
import { reconcileBassAuthorityWithPersisted } from "./completedBassResultStore";
import { describeBassFreshnessDelta } from "./bassFreshnessAuthority";
import { publishBassReconciliationStatus, useBassReadState } from "./bassReconciliationStatus";
import { captureBassIdentity, BASS_IDENTITY_STAGE } from "./bassIdentityDiagnostics";

export function useBassAuthorityReconciliation({
  scopeId = "free",
  versionId = "free",
  projectHydrationReady = false,
  authorityHydrationSettled = false,
  // Whether THIS surface owns the hydrated P14 target bank. It gates only the
  // diagnostic digest written beside the bank — never reconciliation itself.
  // A report route passes false: the bank is read from the same cache record by
  // the store, and a surface that does not own the bank must not write to it.
  targetCacheHydrated = false,
  // Where this instance runs (room_designer / shared_restore), for diagnostics.
  reconciliationSource = null,
  // Reported for runtime proof only. It is deliberately NOT a gate: in the Room
  // Designer it means the room-physics worker has produced its curve, which only
  // happens after a calculation — requiring it would reintroduce recalculation
  // on open. Identity readiness is what this hook actually needs.
  inputsValid = null,
  cacheKey = null,
  baseDesignFingerprint = null,
  fingerprints = null,
  fingerprintInputs = null,
  requested = null,
  targetKey = null,
  roomDims = null,
  rspPosition = null,
  seatingPositions = null,
  sources = null,
  usableLfHz = null,
  optimisationTransitionHz = null,
  optimiserVersions = null,
  authorityStatus = null,
  authorityCurrentFingerprint = null,
  manualRequestActive = false,
  calculationInProgress = false,
} = {}) {
  // ── Identity readiness ────────────────────────────────────────────────
  // Every input below feeds the calibration fingerprint, so a missing one
  // produces a key that describes nothing real. The room-response curve is
  // deliberately NOT required: it is not an identity input, and on a read-only
  // open it is empty until background preparation runs.
  const identityReadiness = useMemo(
    () => isBassIdentityReady({
      roomDims,
      rspPosition,
      seatingPositions,
      sources,
      productCapabilities: fingerprintInputs?.productCapabilities,
      usableLfHz,
      optimisationTransitionHz,
      requested,
      targetKey,
    }),
    [roomDims, rspPosition, seatingPositions, sources, fingerprintInputs?.productCapabilities, usableLfHz, optimisationTransitionHz, requested, targetKey],
  );
  const identityInputsReady = projectHydrationReady && identityReadiness.ready;

  // Eligible as soon as every identity input is resolved and a key can be built
  // from them (no fallback/default values remain — each one is a readiness input).
  const identityEligible = identityInputsReady && !!cacheKey;

  // Hook-mounted proof, written before any eligibility test, so "never mounted"
  // is distinguishable from "mounted but not yet eligible".
  useEffect(() => {
    publishBassReconciliationStatus(scopeId, versionId, {
      hookMounted: true,
      source: reconciliationSource,
    });
  }, [scopeId, versionId, reconciliationSource]);

  const digest = useMemo(
    () => (identityEligible ? JSON.stringify(buildFingerprintInputDigest(fingerprintInputs, requested)) : null),
    [identityEligible, fingerprintInputs, requested],
  );
  // Readable after the async read: the guard compares the identity as it is NOW
  // against the identity the match was computed from.
  // Tracks the live identity the hook is currently rendering for. The async
  // reconciliation guard compares the scope (projectId + versionId) AND the
  // fingerprint/digest the match was built from against the values live NOW,
  // so a result computed for one project/version can never be applied to a
  // different one — even if two scopes happened to share a fingerprint.
  const latestIdentityRef = useRef({ cacheKey: null, digest: null, scopeId: null, versionId: null });
  latestIdentityRef.current = { cacheKey, digest, scopeId, versionId };

  // Publish every eligibility exit; a mounted hook must never fail silently.
  useEffect(() => {
    const blocked = !scopeId || scopeId === "free" || !versionId || versionId === "free" ? "missing projectId/versionId"
      : !projectHydrationReady ? "missing design state"
        : !authorityHydrationSettled ? "missing bass row: hydration pending"
          : !identityEligible ? (identityReadiness.reason || "identity not ready")
            : !fingerprints || !targetKey || !baseDesignFingerprint ? "effect guard false: missing fingerprint context"
              : manualRequestActive || calculationInProgress ? "effect guard false: calculation active" : null;
    publishBassReconciliationStatus(scopeId, versionId, {
      designStateReceived: projectHydrationReady,
      identityReady: identityEligible,
      identityMissing: identityReadiness.missing,
      inputsValid: inputsValid === true,
      cacheKeyBuilt: !!cacheKey,
      cacheKey,
      baseDesignFingerprint,
      ...(blocked ? { ran: false, blockedReason: blocked, authorityStatusBefore: authorityStatus, authorityStatusAfter: authorityStatus } : {}),
    });
  }, [scopeId, versionId, projectHydrationReady, authorityHydrationSettled, identityEligible, identityReadiness, inputsValid, cacheKey, baseDesignFingerprint, fingerprints, targetKey, manualRequestActive, calculationInProgress, authorityStatus]);

  // ── Reconciliation ────────────────────────────────────────────────────
  const readState=useBassReadState(scopeId,versionId);
  const reconciliationScope=useRef(null);
  const reconciliationRef = useRef({ fingerprint: null, matched: null, source: null, reason: null, differences: null });
  useEffect(() => {
    if (!projectHydrationReady || !authorityHydrationSettled) return;
    if (!identityEligible) return;
    if (!fingerprints || !targetKey || !baseDesignFingerprint) return;
    if (manualRequestActive || calculationInProgress) return;
    // Reconciliation is scoped by project ID, version ID AND fingerprint — never
    // fingerprint alone. An unresolved "free" scope is rejected here too, so the
    // async read inside the store never runs for a scope it would have to refuse.
    if (!scopeId || scopeId === "free" || !versionId || versionId === "free") return;
    const scopeKey=JSON.stringify([scopeId,versionId,cacheKey,digest]);
    if(readState==='unavailable'){reconciliationScope.current=null;return;}
    if(reconciliationScope.current===scopeKey)return;
    reconciliationScope.current=scopeKey;

    const alreadyCurrent = authorityStatus === "AUTHORITATIVE" && authorityCurrentFingerprint === cacheKey;
    reconciliationRef.current = { fingerprint: cacheKey, matched: null, source: null, reason: null, differences: null };

    publishBassReconciliationStatus(scopeId, versionId, {
      hookMounted: true,
      source: reconciliationSource,
      identityReady: true,
      inputsValid: inputsValid === true,
      cacheKeyBuilt: true,
      cacheKey,
      matched: null,
      matchSource: null,
      ran: true,
      reason: "reconciling", blockedReason: null,
      writeAttempted: false,
      writeSucceeded: null,
      differences: null,
      authorityStatusBefore: authorityStatus,
      authorityCurrentFingerprintBefore: authorityCurrentFingerprint,
    });

    if (alreadyCurrent) {
      reconciliationRef.current = { fingerprint: cacheKey, matched: true, source: "already-current", reason: null, differences: null };
      publishBassReconciliationStatus(scopeId, versionId, {
        matched: true,
        matchSource: "already-current",
        matchedFingerprint: cacheKey,
        authorityStatusAfter: authorityStatus,
        reason: "already-current",
      });
      return;
    }

    const identity = buildBassIdentity({
      fingerprints,
      cacheKey,
      baseDesignFingerprint,
      requested,
      targetKey,
      optimiserVersions,
    });
    safeConsole.log("bass-authority-reconcile", JSON.stringify({ projectId: scopeId, versionId, source: reconciliationSource, identity }));

    const callFingerprint = cacheKey;
    const callDigest = digest;

    reconcileBassAuthorityWithPersisted(scopeId, versionId, {
      identity,
      requestedP14Identity: requested,
      // Re-verified after the cache read: if the live identity no longer matches
      // the one this match was built from, the result is discarded and the next
      // eligible identity is awaited.
      verifyIdentity: () => latestIdentityRef.current.cacheKey === callFingerprint
        && latestIdentityRef.current.digest === callDigest
        && latestIdentityRef.current.scopeId === scopeId
        && latestIdentityRef.current.versionId === versionId,
    })
      .then((outcome) => {
        if (!outcome || outcome.fingerprint !== cacheKey || latestIdentityRef.current.cacheKey!==cacheKey
            || latestIdentityRef.current.digest!==callDigest || reconciliationScope.current!==scopeKey) return;
        // The result is for the project/version the reconciliation was started
        // for. If the live identity has moved to a different scope while the
        // cache record was being read, the result is discarded — it is never
        // applied to a different project/version.
        if (latestIdentityRef.current.scopeId !== scopeId || latestIdentityRef.current.versionId !== versionId) return;
        const differences = !outcome.matched && outcome.reason?.startsWith("no-saved-contract-for-rebuilt-identity") && targetCacheHydrated
          ? describeFingerprintDifferences(digest, getFingerprintInputDigest(scopeId, versionId, authorityCurrentFingerprint))
          : null;
        reconciliationRef.current = {
          fingerprint: cacheKey,
          matched: !!outcome.matched,
          source: outcome.source || null,
          reason: outcome.reason || null,
          differences,
        };
        if (outcome.matched && targetCacheHydrated) {
          setFingerprintInputDigest(scopeId, versionId, cacheKey, digest);
        }
        publishBassReconciliationStatus(scopeId, versionId, {
          source: reconciliationSource,
          identityReady: true,
          // Every differing identity field, classified by whether it may
          // legitimately stale the published report (physical design,
          // calculation authority, applied calibration) or never can by itself
          // (unapplied candidate, optimiser run metadata, diagnostics,
          // presentation). This is the field-by-field delta behind a stale
          // verdict, not just the hash.
          fingerprintDelta: describeBassFreshnessDelta(differences),
          inputsValid: inputsValid === true,
          cacheKeyBuilt: true,
          cacheKey,
          matched: !!outcome.matched,
          matchSource: outcome.source || null,
          matchedFingerprint: outcome.contract?.job?.resultFingerprint || null,
          matchedTargetKey: outcome.targetKey || null,
          reason: outcome.reason || null,
          writeAttempted: outcome.writeAttempted === true,
          differences,
          authorityStatusAfter: outcome.matched ? "AUTHORITATIVE" : authorityStatus,
          authorityCurrentFingerprintAfter: outcome.matched ? callFingerprint : null,
        });
        safeConsole.log("bass-authority-reconcile-outcome", JSON.stringify({
          projectId: scopeId,
          versionId,
          source: reconciliationSource,
          matched: !!outcome.matched,
          source_: outcome.source || null,
          reason: outcome.reason || null,
          targetKey: outcome.targetKey || null,
          differences,
        }));
      })
      .catch((error) => {
        if (reconciliationScope.current!==scopeKey || latestIdentityRef.current.cacheKey!==cacheKey
          || latestIdentityRef.current.scopeId!==scopeId || latestIdentityRef.current.versionId!==versionId)return;
        publishBassReconciliationStatus(scopeId, versionId, {
          ran: true, matched: false, readStatus:'unavailable', reason: `reconciliation-error: ${error?.message || String(error)}`,
          authorityStatusAfter: authorityStatus,
        });
      });
  }, [
    projectHydrationReady,
    authorityHydrationSettled,
    identityEligible,
    cacheKey,
    fingerprints,
    targetKey,
    baseDesignFingerprint,
    manualRequestActive,
    calculationInProgress,
    authorityStatus,
    authorityCurrentFingerprint,
    fingerprintInputs,
    requested,
    scopeId,
    versionId,
    optimiserVersions,
    digest,
    reconciliationSource,
    readState,
    targetCacheHydrated,
    inputsValid,
  ]);

  // ── Bass identity diagnostics capture (BASS_REOPENED) ─────────────────
  // After full hydration and identity readiness, capture the reconstructed
  // identity so it can be diffed against the BASS_PUBLISHED capture. Fires only
  // when the identity is genuinely resolved and no calculation is in flight,
  // so it never captures a transient mid-calc identity. Observability only.
  useEffect(() => {
    if (!projectHydrationReady || !authorityHydrationSettled) return;
    if (!identityEligible) return;
    if (!fingerprints || !targetKey || !baseDesignFingerprint) return;
    if (manualRequestActive || calculationInProgress) return;
    captureBassIdentity({
      projectId: scopeId,
      versionId,
      stage: BASS_IDENTITY_STAGE.REOPENED,
      fingerprintInputs,
      fingerprints,
      requested,
    });
  }, [
    projectHydrationReady,
    authorityHydrationSettled,
    identityEligible,
    fingerprints,
    targetKey,
    baseDesignFingerprint,
    manualRequestActive,
    calculationInProgress,
    scopeId,
    versionId,
    fingerprintInputs,
    requested,
  ]);

  return { identityReadiness, identityInputsReady };
}

export default useBassAuthorityReconciliation;
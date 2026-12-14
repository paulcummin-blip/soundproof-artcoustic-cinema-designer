import { assessmentDisplayState } from './bassCalculationLifecycle.js';
// useSharedBassAuthorityState — the ONE way any P14 / P18 / P19 / P20 surface
// reads the state of the bass result it sits beside.
//
// PRESENTATION ONLY. It assembles exactly the inputs the authority band uses
// and hands them to the single resolver, so every visible badge names the same
// state as the band: Not yet calculated, Update required, Preview, Saving,
// Publishing, Performance Current (or Calculating). It computes no
// engineering value and holds no state of its own.
import { useSharedBassResults } from "@/components/room/bass/bassResultsStore";
import { usePublicationAttempt } from "@/components/engineering/publicationAcknowledgementStore";
import { resolveBassAuthorityState } from "@/components/room/bass/bassAuthorityState";
import { useEffectiveBassLifecycleState } from "@/components/room/bass/bda/useEffectiveBassLifecycle";
import { useBassReconciliationStatus } from "@/components/room/bass/bassReconciliationStatus";

export default function useSharedBassAuthorityState() {
  const shared = useSharedBassResults();
  const publicationAttempt = usePublicationAttempt(
    shared?.scopeId || null,
    shared?.versionId || null,
  );
  // The outcome of the durable write of this version's result. A failed write
  // must never be reported as current, so the band reads it here — it is the
  // same status the write queue publishes, not a second record of it.
  const durableWrite = useBassReconciliationStatus(shared?.scopeId, shared?.versionId);

  const effectiveLifecycle = useEffectiveBassLifecycleState(shared?.scopeId, shared?.versionId, shared?.bassLifecycleState);
  const publication = shared?.engineeringPublication;
  const authorityState = resolveBassAuthorityState({
    projectId: shared?.scopeId,
    versionId: shared?.versionId,
    completedBassAuthority: shared?.completedBassAuthority,
    publicationAttempt,
    engineeringFingerprint: publication?.fingerprint,
    publicationBassFingerprint: publication?.bassFingerprint,
    durable: publication?.durable,
    durableWrite,
    lifecycleState: effectiveLifecycle,
    calculationInProgress: shared?.calculationInProgress,
    placementPreviewActive: shared?.placementPreviewActive,
    // Reuse the existing engineering preflight verdict so a saved bass result
    // whose full design is not eligible is shown as "Bass calculated" rather
    // than an indefinitely active save.
    preflightReady: publication?.preflight?.ready,
  });

  if(shared?.scopeId==='6b1eb2c6945f6dcddaaa5d2b') {
    const d=publication?.durable;
    const info=JSON.stringify([authorityState.code,shared?.completedBassAuthority?.currentFingerprint?.slice(0,25),
      publication?.bassFingerprint?.slice(0,25),publication?.fingerprint,d?.version?.published_fingerprint,d?.publication?.engineering_fingerprint,
      d?.publication?.provenance?.bass_fingerprint?.slice(0,25),d?.acknowledgement?.durably_published,d?.readState,publication?.preflight?.ready,
      publicationAttempt?.status,publicationAttempt?.fingerprint,publicationAttempt?.message?.slice(0,100),durableWrite?.writePending,durableWrite?.readStatus]);
    if(globalThis.__timedAuthority!==info){console.info('[SP restore] '+info);globalThis.__timedAuthority=info}
  }
  return {
    shared,
    publicationAttempt,
    authorityState,
    displayState: assessmentDisplayState(authorityState, effectiveLifecycle),
  };
}

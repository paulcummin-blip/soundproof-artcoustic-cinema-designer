import { useOptimiseWorkflowState } from "@/components/room/bass/optimiseWorkflow/optimiseWorkflowStore";
import { deliverPublication } from '@/components/engineering/deliverPublication';
import { reportClientFailure } from '@/components/systemHealth/clientExperienceMonitor';
import { PERSISTENCE_OUTCOME as OUTCOME, classifyPersistenceWrite } from "@/components/room/bass/persistenceOutcome";
/**
 * useEngineeringPublicationEffect.js
 * ---------------------------------
 * Phase 1A.5 auto-publish effect.
 *
 * Watches the Room Designer's settled design rating and publishes the
 * engineering summary to the database-backed Published Engineering Authority
 * via the publishEngineering backend function.
 *
 * IMPORTANT — this hook does NOT touch the browser handoff. The existing
 * publishDesignReviewHandoff call in RoomDesigner.jsx remains exactly as-is.
 * This hook runs alongside it as a parallel database write. The browser
 * handoff is the legacy compatibility mirror; the database publication is the
 * authoritative store.
 *
 * Phase 1A.5 changes:
 *   - Uses the FULL engineering fingerprint (not bass-only). The fingerprint
 *     changes whenever any published engineering result could change —
 *     room, seating, speakers, subwoofers, screen, RSP, RP22 assumptions,
 *     engine/RP22/algorithm revisions.
 *   - The bass fingerprint is preserved inside the publication provenance for
 *     bass cache lookup, but the publication key is the full engineering
 *     fingerprint.
 *
 * Cold-restore change:
 *   - The publication also carries an optional `report_snapshot` presentation
 *     payload (analysisResult, priceData, seating, placed speakers, showAsdr),
 *     read from the SAME browser handoff snapshot the Room Designer publishes
 *     above. It carries no identity and no metric authority — the engineering
 *     summary remains the sole metric source. This is what lets reports and
 *     Proposal Centre assemble a complete snapshot on a cold load without a
 *     browser-only store.
 *
 * Debounce: the publish is debounced by PUBLISH_DEBOUNCE_MS so intermediate
 * design states (while the user is still dragging, or bass is still settling)
 * do not hammer the backend. The publish fires once after the design settles.
 *
 * Failures are logged but do not block the UI or the browser handoff.
 */

import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { PUBLICATION_CONTRACT_VERSION, buildFrozenReportProject } from '../../../../shared/engineeringPublicationContract.js';
import { useCompletedBassAuthority, isAuthoritativeBassContract, settleCompletedBassPersistence } from '@/components/room/bass/completedBassResultStore';
import { readBassReconciliationStatus } from '@/components/room/bass/bassReconciliationStatus';
import { matchesSavedGeometry } from '@/components/engineering/savedGeometryAuthority';
import { readProjectAnalysisCacheRecord, readProjectRecord, readProjectVersionRecord } from '@/components/state/projectReadCache';
import { sharedPublicationProbe } from '@/components/state/engineeringEntityAccess';
import { getSharedReadContext, isSharedProject, matchesLatestSave } from '@/components/state/sharedProjectStore';
import { engineeringPublicationPreflight } from '@/components/engineering/engineeringPublicationPreflight';
import { base44 } from '@/api/base44Client';
import { ENGINEERING_AUTHORITY_VERSION } from '@/components/proposal/engineeringAuthority';
import { ENGINEERING_SNAPSHOT_VERSION } from '@/components/proposal/engineeringAuthority/buildEngineeringSnapshot';
import { ENGINEERING_SUMMARY_SCHEMA_VERSION } from '@/components/engineering/engineeringSummaryAuthority';
import {
  INSTANCE_AUTHORITY_VERSION,
  BASS_ANALYSIS_CONTRACT_VERSION,
  RP22_BASS_METRIC_SCHEMA_VERSION,
} from '@/lib/bassAuthorityVersion';
import {
  computeEngineeringFingerprint,
} from '@/components/proposal/engineeringAuthority/engineeringFingerprint';
import { readDesignReviewHandoff } from '@/components/state/designReviewHandoff';
import { withBassCacheWriteLock, reserveBassPublication } from '@/components/room/bass/bassCacheWriteLock';
import { bassCacheKey } from '@/components/room/bass/bassCacheKey';
import { canRequestSharedPublication, currentEngineeringPublication, ownerPublicationReadback } from '@/components/engineering/currentEngineeringPublication';
import { fetchDurablePublication, refreshEngineeringPublicationReaders } from '@/components/engineering/versionedEngineeringAuthority';
import { registerEngineeringPublishTrigger } from '@/components/engineering/engineeringPublishTrigger';
import { isLegacyP17Publication } from '@/components/utils/rp22/p17BasisStaleness';
import { statesBassAuthority } from '@/components/engineering/versionedEngineeringAuthority';
import { readPublicationHolder } from '@/components/state/pilotRequestCoordination';
import { newCorrelationId } from '@/components/state/editingControlDiagnostics';
import { getEditingControlState } from '@/components/state/editingControlStore';
import {
  PUBLICATION_ATTEMPT,
  recordPublicationAttempt,
  recordPublicationAttemptGuarded,
  readPublicationAttempt,
  usePublicationAttempt,
} from '@/components/engineering/publicationAcknowledgementStore';
import { decideAutoPublication, AUTO_PUBLICATION_REASON } from '@/components/engineering/autoPublicationDecision';
import {
  computeEngineeringInputsFingerprint,
  computeReportFactsFingerprint,
  reportFactsHydrated,
} from '@/components/engineering/engineeringIdentity';

const PUBLISH_DEBOUNCE_MS = 2000;

/**
 * Read the presentation payload for the publication from the browser handoff
 * snapshot the Room Designer publishes for the SAME project + version. Nothing
 * is recalculated; this is a verbatim copy of already-settled presentation
 * state. The rating envelope is deliberately not copied — it is derived from
 * the published engineering summary on read, so it is never duplicated.
 */
function buildReportSnapshot(projectId, versionId, designState) {
  if (!projectId || !versionId) return null;
  const snapshot = readDesignReviewHandoff(projectId, versionId, { preferStored: false });
  if (!snapshot || !designState?.roomDims || !designState?.screen) return null;
  const frozen = buildFrozenReportProject(designState, { projectId, versionId });
  return {
    report_project: frozen.reportProject,
    capture_missing: frozen.missing,
    analysisResult: snapshot.analysisResult || null,
    priceData: snapshot.priceData || null,
    seatingPositions: designState.seatingPositions || null,
    placedSpeakers: designState.placedSpeakers || null,
    showAsdr: snapshot.showAsdr === true,
  };
}

/**
 * @param {Object} params
 * @param {string|null} params.projectId
 * @param {string|null} params.versionId
 * @param {Object|null} params.designRating  — the appDesignRating object
 * @param {boolean} params.isPublishable      — appDesignRating.isPublishable
 * @param {Object|null} params.engineeringSummary — appDesignRating.engineeringSummary
 * @param {string|null} params.bassFingerprint  — appDesignRating.bassReadiness.fingerprint (bass-only, kept for provenance)
 * @param {boolean} params.ready               — hydration/load ready gate
 * @param {Object}  params.designState         — curated design state for fingerprint computation
 */
export function useEngineeringPublicationEffect({
  projectId,
  versionId,
  isPublishable,
  engineeringSummary,
  bassFingerprint,
  ready,
  minimumSystemMet,
  designState: assessmentDesignState,
  priceMapLoading,
  bassReadiness,
  retainedFromRefresh,
  // The durable Published Engineering publication for this version, read by the
  // caller from readPublishedEngineering. When a saved publication still holds
  // LEGACY P17 evidence (scored level, no windowLevel) and the current design
  // is ready, the effect republishes through the existing canonical path ONCE
  // so the fresh coverage-window basis is written. Null/undefined = no legacy
  // detection (the normal path runs unchanged).
  durablePublication = null,
}) {
  // Read selected-version identity only; never substitute its design or project facts.
  const sharedProject = !!projectId && isSharedProject(projectId);
  const [selectedVersion, setSelectedVersion] = useState(null);
  useEffect(() => {
    let active = true;
    setSelectedVersion(null);
    if (projectId && versionId) {
      const read = sharedProject ? readProjectVersionRecord(versionId) : base44.entities.ProjectVersion.get(versionId);
      read.then((version) => {
        if (active && version?.id === versionId && version.project_id === projectId) setSelectedVersion(version);
      }).catch(() => {});
    }
    return () => { active = false; };
  }, [projectId, versionId, sharedProject]);
  // The project's own identity, read from the authoritative project record. Used
  // only to complete the frozen identity when the loaded design state states none.
  const [projectIdentity, setProjectIdentity] = useState(null);
  useEffect(() => {
    let active = true;
    if (!projectId) { setProjectIdentity(null); return () => { active = false; }; }
    const read = sharedProject ? readProjectRecord(projectId) : base44.entities.Project.get(projectId);
    read.then((project) => {
      if (active && project?.id === projectId) {
        setProjectIdentity({
          projectId,
          clientName: project.client_name || null,
          projectReference: project.project_reference || null,
        });
      }
    }).catch(() => {});
    return () => { active = false; };
  }, [projectId, sharedProject]);
  const designState = useMemo(() => ({ ...assessmentDesignState,
    // PROJECT IDENTITY TRAVELS WITH THE PUBLICATION. The client name and the
    // project reference are frozen with the report facts so the report can print
    // them. The design state's own identity is used when it states one; the
    // project record is the source when it does not, so a design pinned before
    // the identity reached the designer is never frozen with an empty one — which
    // is what left the cover and the technical overview reading a dash.
    clientName: assessmentDesignState?.clientName || (projectIdentity?.projectId === projectId ? projectIdentity.clientName : null) || null,
    projectReference: assessmentDesignState?.projectReference || (projectIdentity?.projectId === projectId ? projectIdentity.projectReference : null) || null,
    versionName: selectedVersion?.id === versionId && selectedVersion.project_id === projectId ? selectedVersion.version_name : null,
  }), [assessmentDesignState, selectedVersion, projectIdentity, projectId, versionId]);
  const completedBassAuthority = useCompletedBassAuthority(projectId || 'free', versionId || 'free');
  const [retrySequence, setRetrySequence] = useState(0);
  const attempt = usePublicationAttempt(projectId, versionId);
  const lastPublishedFingerprintRef = useRef(null);
  const verifiedReopen = useRef(null);
  const debounceTimerRef = useRef(null);

  // Compute the full engineering fingerprint from the design state + versions.
  // This is memoized so it only changes when the design state actually changes.
  const explicitRequestRef = useRef(false);
  const nextCheck = useRef(null);
  // Keep the calculated baseline available to ADI. Avoid writing a second
  // full report snapshot for a design being tuned. The version's next
  // phase re-evaluates publication with the current inputs, even on cancel.
  const phase = useOptimiseWorkflowState(projectId, versionId).status;
  const tuning = phase === "optimising" || phase === "applying";
  const identityLoaded = projectIdentity?.projectId === projectId;
  // The engineering inputs alone: the existing fingerprint logic without the
  // frozen report facts, so derived placement noise never moves it.
  const inputsFingerprint = useMemo(() => computeEngineeringInputsFingerprint(designState, {
    engineVersion: ENGINEERING_AUTHORITY_VERSION,
    rp22Version: String(RP22_BASS_METRIC_SCHEMA_VERSION),
    algorithmVersion: String(BASS_ANALYSIS_CONTRACT_VERSION),
    instanceAuthorityVersion: INSTANCE_AUTHORITY_VERSION,
    summarySchemaVersion: ENGINEERING_SUMMARY_SCHEMA_VERSION,
  }), [designState]);
  const engineeringFingerprint = useMemo(() => {
    if (!designState) return null;
    return computeEngineeringFingerprint(designState, {
      engineVersion: ENGINEERING_AUTHORITY_VERSION,
      rp22Version: String(RP22_BASS_METRIC_SCHEMA_VERSION),
      algorithmVersion: String(BASS_ANALYSIS_CONTRACT_VERSION),
      instanceAuthorityVersion: INSTANCE_AUTHORITY_VERSION,
      summarySchemaVersion: ENGINEERING_SUMMARY_SCHEMA_VERSION,
      publicationContractVersion: PUBLICATION_CONTRACT_VERSION,
      bassFingerprint,
    });
  }, [designState, bassFingerprint]);

  const preflight = engineeringPublicationPreflight({
    projectId, versionId, ready, minimumSystemMet, isPublishable, engineeringSummary,
    engineeringFingerprint, bassReadiness, retainedFromRefresh, designState, completedBassAuthority,
    reportSnapshot: buildReportSnapshot(projectId, versionId, designState),
    versions: {
      engine_version: ENGINEERING_AUTHORITY_VERSION,
      rp22_version: String(RP22_BASS_METRIC_SCHEMA_VERSION),
      algorithm_version: String(BASS_ANALYSIS_CONTRACT_VERSION),
    },
  });
  const preflightKey = JSON.stringify(preflight);
  // A new summary object on render is not a changed assessment. Debounce only
  // semantic changes; acknowledgement-store renders must not cancel their own write.
  const summaryKey = JSON.stringify(engineeringSummary);
  const publicationKey = `${projectId}::${versionId}::${engineeringFingerprint}`;
  useEffect(() => {
    verifiedReopen.current = null;
    if (tuning && !explicitRequestRef.current) return;
    // Clear any pending debounce on input change
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    if (!preflight.ready) {
      recordPublicationAttempt(projectId, versionId, {
        status: PUBLICATION_ATTEMPT.NOT_READY, fingerprint: engineeringFingerprint,
        message: 'Not ready: ' + preflight.reason, missing: preflight.missing, gates: preflight.gates,
        assessmentComplete: preflight.assessmentComplete,
      });
      return;
    }

    // Must have an engineering summary and the full engineering fingerprint
    if (!engineeringSummary || !engineeringFingerprint) {
      return;
    }

    // Never save a partial summary. A summary assembled before the completed
    // bass authority settled carries the RP22 parameters but no P14/P18/P19,
    // and saving it is what left every restored report with empty bass boxes.
    // A publishable rating always states its bass results (settled bass, or
    // retained same-fingerprint bass), so this blocks only the partial case.
    if (!statesBassAuthority(engineeringSummary)) {
      return;
    }

    // Idempotency: skip if we already published this exact fingerprint
    // in this session (the backend is also idempotent, but this avoids
    // redundant network calls).
    if (lastPublishedFingerprintRef.current === publicationKey) {
      return;
    }

    recordPublicationAttempt(projectId, versionId, {
      status: PUBLICATION_ATTEMPT.QUEUED, fingerprint: engineeringFingerprint,
      message: 'Waiting for assessment to settle before publishing.', gates: preflight.gates,
      publisherRegistered: true,
    });
    let started = false;
    let bassVerified = false;
    const releasePublication = reserveBassPublication(bassCacheKey(projectId, versionId));
    let ownerContext = null;
    let cancelBackoff = null;
    let publicationRequestSent = false;
    let failureKind = OUTCOME.VERIFICATION_UNAVAILABLE;
    let cancelled = false;
    debounceTimerRef.current = setTimeout(async () => {
      started = true;
      debounceTimerRef.current = null;
      const startedAt = Date.now();
      try {
        // A verified existing publication short-circuits every save-oriented
        // read. The regular reader and this check use the same authorised call.
        const requested = nextCheck.current;
        const checking = requested?.key===publicationKey && requested.verifyOnly;
        const saved = await fetchDurablePublication(projectId, versionId, {
          force: requested?.key===publicationKey, joinPending: true,
        });
        if (cancelled) return;
        if(nextCheck.current===requested) nextCheck.current=null;
        // A newer selection wins while Documents & Assets was waiting.
        if (requested?.key === publicationKey && requested.missingOnly && saved.readState === 'success'
            && (saved.version?.id !== versionId || saved.status !== 'not_calculated'
              || saved.version?.published_fingerprint || saved.publication)) {
          recordPublicationAttemptGuarded(projectId, versionId, {
            status: PUBLICATION_ATTEMPT.CANCELLED, fingerprint: engineeringFingerprint,
            message: 'Checking the updated design version.',
          });
          refreshEngineeringPublicationReaders(projectId, versionId);
          return;
        }
        // The report facts as they stand now, from the same settled snapshot a
        // publication would freeze. Compared only once fully hydrated.
        const settledPriceData = readDesignReviewHandoff(projectId, versionId, { preferStored: false })?.priceData || null;
        const currentIdentity = {
          inputsFingerprint,
          reportFactsFingerprint: computeReportFactsFingerprint(designState, settledPriceData),
          bassFingerprint: bassFingerprint || null,
          hydrated: reportFactsHydrated({ identityLoaded, designState, priceData: settledPriceData }),
        };
        const current = currentEngineeringPublication(saved, { projectId, versionId, engineeringFingerprint, bassFingerprint });
        // ADI-ARCH-01 Blocker 3: the exact-key fast path may short-circuit ONLY
        // when the prior publication is fully stamped AND every stamp matches the
        // current hydrated identities AND the request is not explicit. An
        // unstamped legacy key, a pricing/identity/projector-only change, or an
        // incomplete hydration falls through to decideAutoPublication, which
        // either fails closed or requests the bounded same-key compatibility write.
        const priorStamped = !!(current?.provenance?.engineering_inputs_fingerprint
          && current?.provenance?.report_facts_fingerprint);
        const stampsMatch = priorStamped && currentIdentity.hydrated
          && current.provenance.engineering_inputs_fingerprint === currentIdentity.inputsFingerprint
          && current.provenance.report_facts_fingerprint === currentIdentity.reportFactsFingerprint
          && (current.provenance.bass_fingerprint || null) === (currentIdentity.bassFingerprint || null);
        if (current && !isLegacyP17Publication(current) && stampsMatch && !explicitRequestRef.current) {
          lastPublishedFingerprintRef.current = publicationKey;
          recordPublicationAttemptGuarded(projectId, versionId, {
            status: PUBLICATION_ATTEMPT.ACKNOWLEDGED,
            fingerprint: engineeringFingerprint,
            publishedAt: saved?.version?.published_at || null,
            gates: preflight.gates,
            assessmentComplete: preflight.assessmentComplete,
          });
          return;
        }
        if (saved.readState !== 'success') {
          throw Object.assign(new Error('Existing engineering publication could not be verified.'), {
            verificationStage: 'engineering_read', httpStatus: saved.httpStatus,
          });
        }
        // A verified prior durable publication is never replaced by a passive
        // reopen, editing acquisition, read retry or derived-state drift. The
        // decision reads only durable evidence: the identities stamped in the
        // prior publication's provenance against the current hydrated identities.
        const decision = decideAutoPublication({
          saved, projectId, versionId,
          explicit: explicitRequestRef.current === true,
          current: currentIdentity,
          isLegacy: isLegacyP17Publication,
        });
        // A manual read retry cannot itself write, even when no publication
        // was found. A new calculation follows the normal design/lease gates.
        if (checking && decision.publish) {
          throw Object.assign(new Error('Current bass results need updating.'), {
            verificationStage:saved.status==='stale' && saved.evidenceState!=='missing'?'bass_mismatch':'bass_incomplete',
          });
        }
        if (!decision.publish) {
          if (cancelled) return;
          // Fail-closed reasons that must surface, not silently acknowledge: an
          // unavailable or ambiguous durable lookup is recorded as a failed
          // attempt so the gate stays closed and the designer can retry, while
          // incomplete hydration / missing inputs are a transient wait.
          if (decision.reason === 'read-not-verified') {
            throw new Error('Existing engineering publication could not be verified.');
          }
          if (decision.reason === 'prior-unverified-ambiguous-lookup') {
            throw new Error('The saved engineering authority could not be verified against the current version. Retry publication after verification.');
          }
          if (import.meta.env?.DEV) console.info("[engineering-reuse]", decision.reason, decision.prior?.engineering_fingerprint, engineeringFingerprint);
          if (decision.reason !== AUTO_PUBLICATION_REASON.UNCHANGED_REOPEN) {
            recordPublicationAttemptGuarded(projectId, versionId, {
              status: PUBLICATION_ATTEMPT.NOT_READY, fingerprint: engineeringFingerprint,
              message: 'Waiting for current design details and results.', gates: preflight.gates,
            });
            return;
          }
          // Bind the live fingerprint to the saved one only after the full
          // hydrated comparison. Never persist this display-only association.
          verifiedReopen.current = { publicationKey, currentIdentity, prior: decision.prior.engineering_fingerprint };
          recordPublicationAttempt(projectId, versionId, {
            status: PUBLICATION_ATTEMPT.ACKNOWLEDGED,
            fingerprint: decision.prior?.engineering_fingerprint || engineeringFingerprint,
            publishedAt: saved?.version?.published_at || decision.prior?.published_at || null,
            message: 'Saved engineering authority verified. The saved design is unchanged.',
            gates: preflight.gates,
            assessmentComplete: preflight.assessmentComplete,
            publisherRegistered: true,
          });
          return;
        }
        // Bass authority writes are coalesced for 3s; this publication debounce
        // is 2s. Settle the existing version-scoped write first, then verify its
        // read-back identity. Never send a premature/conflicting publication.
        if (bassFingerprint) {
          const written = await settleCompletedBassPersistence(projectId, versionId);
          if (cancelled) {
            // The effect was superseded during the bass settle. Record a
            // terminal CANCELLED so the attempt is never stranded in QUEUED.
            recordPublicationAttemptGuarded(projectId, versionId, {
              status: PUBLICATION_ATTEMPT.CANCELLED, fingerprint: engineeringFingerprint,
              message: 'Publication cancelled during bass save: the assessment changed before the write settled.',
            });
            return;
          }
          if (written === false) {
            const bass = readBassReconciliationStatus(projectId, versionId);
            failureKind = bass?.persistenceOutcome || OUTCOME.VERIFICATION_UNAVAILABLE;
            throw new Error(bass?.writeError || 'The current bass evidence could not be verified.');
          }
        }
        const publishAfterCache = async () => {
          if (cancelled) return null;
          // All three are independent preflight reads under the same lock.
          // Shared projects still check the live editing fence first.
          const readGeometry = () => Promise.all([
            readProjectVersionRecord(versionId, { force: true }),
            readProjectRecord(projectId, { force: true }),
          ]);
          let geometry, probe, probeControl;
          if (bassFingerprint) {
            if (sharedProject && isSharedProject(projectId)) {
              probeControl = getEditingControlState();
              if (probeControl.projectId !== String(projectId) || probeControl.status !== 'editing' ||
                  !probeControl.session || !(probeControl.expiresAt > Date.now())) {
                failureKind = OUTCOME.ADMISSION_DENIED;
                throw new Error('Editing control must be verified before publication.');
              }
              probe = await sharedPublicationProbe(projectId,versionId,probeControl);
            }
            const [record, parallelGeometry] = probe ? [probe.record,null] : await Promise.all([
              readProjectAnalysisCacheRecord(projectId, versionId, { force: true, authorityOnly: true }),
              !sharedProject && !isSharedProject(projectId) ? readGeometry() : null,
            ]);
            geometry = parallelGeometry;
            if (cancelled) {
              recordPublicationAttemptGuarded(projectId, versionId, {
                status: PUBLICATION_ATTEMPT.CANCELLED, fingerprint: engineeringFingerprint,
                message: 'Publication cancelled during bass verification: the assessment changed before the write settled.',
              });
              return;
            }
            if (record?.current_fingerprint !== bassFingerprint
              || !isAuthoritativeBassContract(record?.completed_by_fingerprint?.[bassFingerprint])) {
              const mismatch = !!record?.current_fingerprint && record.current_fingerprint !== bassFingerprint;
              throw Object.assign(new Error('Saved bass verification failed: fingerprint match=' + (record?.current_fingerprint === bassFingerprint) + ', contract present=' + !!record?.completed_by_fingerprint?.[bassFingerprint] + ', authority valid=' + isAuthoritativeBassContract(record?.completed_by_fingerprint?.[bassFingerprint]) + '. Retry publication after calculation completes.'), {
                verificationStage: !record ? 'bass_read' : mismatch ? 'bass_mismatch' : 'bass_incomplete',
              });
            }
            bassVerified = true;
          }
          if (isSharedProject(projectId)) {
            const { session, fence, expiresAt } = getEditingControlState();
            const isCurrent = () => {
              const control = getEditingControlState();
              return !cancelled && control.status === 'editing' && !!session
                && control.projectId === String(projectId) && control.session === session
                && control.fence === fence && control.expiresAt > Date.now();
            };
            if (!isCurrent()) {
              failureKind = OUTCOME.ADMISSION_DENIED;
              throw new Error('Editing control must be verified before publication.');
            }
            if (probe?.check && (probeControl.session !== session || probeControl.fence !== fence ||
                !matchesLatestSave(projectId,versionId,probe.check.version?.updated_date))) {
              throw new Error('Shared design changed during verification.');
            }
            const holder = probe?.check ? {data:probe.check} : await readPublicationHolder(base44, {
              action: 'holder', project_id: projectId, correlation_id: newCorrelationId(),
            }, { isCurrent, deadline: expiresAt, priority: 1 });
            if (cancelled) return null;
            if (!isCurrent() || !canRequestSharedPublication(holder?.data, fence)) {
              failureKind = OUTCOME.ADMISSION_DENIED;
              throw new Error('A controlled operation is still settling or editing control could not be verified.');
            }
          }
          // Read the presentation payload at fire time so it reflects the most
          // recent settled handoff publication.
          const reportSnapshot = buildReportSnapshot(projectId, versionId, designState);
          // A matching live cache alone cannot certify a saved version. Check
          // the same canonical rows we are about to freeze at the write boundary.
          if (probe && !isSharedProject(projectId)) throw new Error('Project context changed during verification.');
          const [storedVersion, storedRoom] = probe?.check ? [probe.check.version,probe.check.project] :
            geometry && !isSharedProject(projectId) ? geometry : await readGeometry();
          if (cancelled) return null;
          if (requested?.key === publicationKey && requested.missingOnly &&
              (storedVersion?.published_fingerprint || !saved.version?.revision ||
                saved.version.revision !== storedVersion?.updated_date)) {
            refreshEngineeringPublicationReaders(projectId, versionId);
            throw new Error('The design changed while checking results. Check the current version again.');
          }
          if (!storedRoom || !matchesSavedGeometry(projectId, versionId, storedVersion, reportSnapshot, storedRoom)) {
            recordPublicationAttemptGuarded(projectId, versionId, {
              status: PUBLICATION_ATTEMPT.NOT_READY, fingerprint: engineeringFingerprint,
              message: 'Waiting for saved room and seating to match this assessment.',
              assessmentComplete: false, gates: preflight.gates,
            });
            return null;
          }
          recordPublicationAttempt(projectId, versionId, {
            status: PUBLICATION_ATTEMPT.PUBLISHING,
            fingerprint: engineeringFingerprint,
            publisherRegistered: true,
          });
          publicationRequestSent = true;
          const request = {
            expected_version_revision: storedVersion.updated_date,
            project_id: projectId,
            version_id: versionId,
            engineering_summary: engineeringSummary,
            engineering_fingerprint: engineeringFingerprint,
            publication_contract_version: PUBLICATION_CONTRACT_VERSION,
            // SHARE-02Q2: a collaborator proves current editing control; the server
            // ignores these for ordinary owner publication.
            ...(() => {
              const ec = getEditingControlState();
              return ec.status === 'editing' && ec.session && String(ec.projectId) === String(projectId)
                ? { editing_session: ec.session, editing_fence: ec.fence }
                : {};
            })(),
            ...(reportSnapshot ? { report_snapshot: reportSnapshot } : {}),
            engine_version: ENGINEERING_AUTHORITY_VERSION,
            rp22_version: String(RP22_BASS_METRIC_SCHEMA_VERSION),
            algorithm_version: String(BASS_ANALYSIS_CONTRACT_VERSION),
            publication_reason: 'auto-settled',
            provenance: {
              snapshot_version: ENGINEERING_SNAPSHOT_VERSION,
              instance_authority_version: INSTANCE_AUTHORITY_VERSION,
              summary_schema_version: ENGINEERING_SUMMARY_SCHEMA_VERSION,
              bass_fingerprint: bassFingerprint
                || completedBassAuthority?.contract?.job?.resultFingerprint
                || null,
              // Durable link to the exact saved inputs and report facts this
              // publication represents. Read back by every browser and session.
              engineering_inputs_fingerprint: inputsFingerprint,
              report_facts_fingerprint: computeReportFactsFingerprint(designState, reportSnapshot?.priceData),
            },
          };
          if (!sharedProject && storedVersion.controlled_save !== true && !request.editing_session) {
            ownerContext = getSharedReadContext();
          }
          return deliverPublication({
            request, invoke: payload => base44.functions.invoke('publishEngineering', payload),
            deferEvidenceRetry: true,
            canContinue: () => !cancelled && !isSharedProject(projectId),
            standalone: !sharedProject && storedVersion.controlled_save!==true && !request.editing_session,
            readCurrent: () => fetchDurablePublication(projectId,versionId,{force:true}),
          });
        };
        // The P14 target-bank writer and the completed-result writer share
        // this lock. Hold it through readback and publication admission.
        const lockKey = bassCacheKey(projectId, versionId);
        let response = await withBassCacheWriteLock(lockKey, publishAfterCache);
        if (response?.retryEvidence) {
          const deferred = response;
          if (cancelled) return;
          if (isSharedProject(projectId)) throw new Error('Editing control changed during publication.');
          recordPublicationAttemptGuarded(projectId, versionId, {
            status: PUBLICATION_ATTEMPT.QUEUED, fingerprint: engineeringFingerprint,
            message: 'Storage is busy. Saving will resume automatically.', gates: preflight.gates,
            assessmentComplete: preflight.assessmentComplete, publisherRegistered: true,
          });
          await new Promise(resolve => {
            const timer = setTimeout(resolve, deferred.delayMs);
            cancelBackoff = () => { clearTimeout(timer); resolve(); };
          });
          cancelBackoff = null;
          if (cancelled) return;
          if (isSharedProject(projectId)) throw new Error('Editing control changed during publication.');
          response = await withBassCacheWriteLock(lockKey, deferred.retryEvidence);
        }
        // The effect may have been superseded while the backend call was in
        // flight. Do NOT process the response — a newer effect run owns the
        // current attempt state. The guarded recorder would block a stale
        // terminal overwrite anyway, but returning here avoids a spurious
        // refresh/readers notification for a fingerprint that is no longer
        // current.
        if (cancelled) {
          recordPublicationAttemptGuarded(projectId, versionId, {
            status: PUBLICATION_ATTEMPT.CANCELLED, fingerprint: engineeringFingerprint,
          });
          return;
        }
        // The acknowledgement is the server's audit of the STORED publication,
        // read back by fingerprint. Only an acknowledged write counts as
        // published — a request that returned without one does not, and the
        // report gate will say so instead of reporting Current.
        const body = response?.data || response || {};
        if (response === null) return;
        const acknowledgement = body.acknowledgement || null;
        const recoveredWrites=body.recovered_writes || [];
        if (response?.recovery?.firstStatus === 409) {
          reportClientFailure({code:'DATA_REQUEST_FAILED',operation:'function:publishEngineering',
            projectId,versionId,http_status:409,
            detail:'Selection revision conflict. Exact stored publication confirmed by a fresh read. No repeat write.'});
        }
        if (recoveredWrites.length) {
          reportClientFailure({code:'DATA_REQUEST_FAILED',operation:'function:publishEngineering',
            projectId,versionId,http_status:recoveredWrites[0].status,
            detail:'Engineering mutation response failed. Verified by stored readback at '+recoveredWrites.map(r=>r.stage).join(', ')});
        }
        if (acknowledgement?.durably_published === true && acknowledgement.complete === true &&
            acknowledgement.fingerprint_matches === true && body.version?.id===versionId &&
            body.version.published_fingerprint===engineeringFingerprint &&
            body.publication?.engineering_fingerprint===engineeringFingerprint &&
            body.publication.published_at && body.publication.published_at===body.version.published_at &&
            body.editing_settled!==false) {
          const readback = ownerContext && !response?.recovery && !recoveredWrites.length &&
            ownerPublicationReadback(body, { projectId, versionId, engineeringFingerprint, bassFingerprint, inputsFingerprint });
          refreshEngineeringPublicationReaders(projectId, versionId, readback ? {context: ownerContext, result: readback} : null);
          explicitRequestRef.current = false;
          lastPublishedFingerprintRef.current = publicationKey;
          recordPublicationAttemptGuarded(projectId, versionId, {
            status: PUBLICATION_ATTEMPT.ACKNOWLEDGED,
            fingerprint: engineeringFingerprint,
            publishedAt: body?.version?.published_at || null,
            httpStatus: response?.status || null,
            recovery: response.recovery || (recoveredWrites.length ? {action:'verified_write',stages:recoveredWrites} : null),
            gates: preflight.gates,
            assessmentComplete: preflight.assessmentComplete,
            publisherRegistered: true,
          });
        } else {
          recordPublicationAttemptGuarded(projectId, versionId, {
            status: PUBLICATION_ATTEMPT.FAILED,
            fingerprint: engineeringFingerprint,
            publicationOnly: bassVerified,
            failureKind: body?.error ? classifyPersistenceWrite({ response: response || { data: body } }) : OUTCOME.OUTCOME_UNVERIFIED,
            publicationRequestSent,
            missing: acknowledgement?.missing || [],
            httpStatus: response?.status || null,
            gates: preflight.gates,
            message: body?.message
              || `The saved assessment is incomplete (${(acknowledgement?.missing || []).map((item) => item?.label || item?.key).join(', ') || 'unknown reason'}).`,
          });
          console.error('[publishEngineering] not acknowledged:', body?.message || acknowledgement?.status || 'unknown');
        }
      } catch (err) {
        if (cancelled && !publicationRequestSent) return;
        if (!cancelled && err?.response?.status === 409 && err?.response?.data?.error === 'PUBLICATION_UNVERIFIED') {
          reportClientFailure({code:'DATA_REQUEST_FAILED',operation:'function:publishEngineering',
            projectId,versionId,http_status:409,
            detail:'Engineering publication unverified at '+String(err.response.data.stage || 'selection')});
        }
        // Record the phase that stopped. Failed verification before sending
        // and a lost acknowledgement do not establish a publication failure.
        recordPublicationAttemptGuarded(projectId, versionId, {
          status: PUBLICATION_ATTEMPT.FAILED,
          fingerprint: engineeringFingerprint,
          publicationOnly: bassVerified,
          failureKind: publicationRequestSent ? classifyPersistenceWrite(err) : failureKind,
          publicationRequestSent,
          message: err?.response?.data?.message || err?.message || 'Engineering publication could not be verified.',
          missing: err?.response?.data?.acknowledgement?.missing || [],
          httpStatus: err?.response?.status || err?.httpStatus || null,
          verificationStage: err?.verificationStage || null,
          assessmentComplete: preflight.assessmentComplete,
          gates: preflight.gates,
        });
        console.error('[publishEngineering] attempt stopped:', err?.message || err);
      } finally {
        releasePublication();
      }
    }, nextCheck.current?.key === publicationKey ? 0 : PUBLISH_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      cancelBackoff?.();
      if (!publicationRequestSent) releasePublication();
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
        if (!started) recordPublicationAttemptGuarded(projectId, versionId, {
          status: PUBLICATION_ATTEMPT.CANCELLED, fingerprint: engineeringFingerprint,
          message: 'Publication cancelled before sending: assessment changed or Room Designer closed. Reopen this version and publish the settled assessment.',
        });
      }
      // If the debounce already fired, the async path records its own terminal
      // CANCELLED on the cancelled early-returns, or its terminal ACKNOWLEDGED
      // / FAILED if the backend responded. Either way the attempt never stays
      // stranded in PUBLISHING.
    };
  }, [projectId, versionId, ready, isPublishable, summaryKey, engineeringFingerprint, inputsFingerprint, identityLoaded, designState.versionName, designState.name, priceMapLoading, bassFingerprint, preflightKey, retrySequence, tuning]);

  // The manual publish action, and the SAME action other surfaces ask for when a
  // completed result is not yet published (the bass result band's "Publish
  // Current Assessment"). It only clears the session idempotency guard and asks
  // this effect to run again — it publishes nothing itself, and adds no second
  // path to publishEngineering.
  // `publish({ passive: true })` is the automatic request from the bass band:
  // it asks the gate, and never counts as a reason to publish. Every other call
  // (a click, Retry save, the legacy-P17 migration) is an explicit request.
  const publish = useCallback((request) => {
    if (request?.missingOnly && (tuning || !preflight.ready || !bassFingerprint ||
        request.bassFingerprint !== bassFingerprint)) return false;
    // The same preflight as auto-publication: a manual click must explain a
    // refused assessment immediately, never bypass it or silently do nothing.
    if (!preflight.ready) {
      recordPublicationAttempt(projectId, versionId, {
        status: PUBLICATION_ATTEMPT.NOT_READY, fingerprint: engineeringFingerprint,
        message: 'Cannot publish yet: ' + preflight.reason,
        missing: preflight.missing, gates: preflight.gates,
        assessmentComplete: preflight.assessmentComplete,
      });
      return false;
    }
    recordPublicationAttempt(projectId, versionId, {
      status: PUBLICATION_ATTEMPT.QUEUED, fingerprint: engineeringFingerprint,
      message: 'Publishing the current assessment.', gates: preflight.gates,
      assessmentComplete: preflight.assessmentComplete,
    });
    // A user-initiated request (click, Retry save, legacy refresh) is the only
    // in-session reason to publish over a verified publication. It is a request
    // flag, never an authority: durable evidence decides everything else.
    nextCheck.current={key:publicationKey,verifyOnly:request?.verifyOnly===true,missingOnly:request?.missingOnly===true};
    if (request?.verifyOnly === true || request?.missingOnly) explicitRequestRef.current = false;
    else if (request?.passive !== true) explicitRequestRef.current = true;
    lastPublishedFingerprintRef.current = null;
    setRetrySequence((value) => value + 1);
    return true;
  }, [projectId, versionId, engineeringFingerprint, preflightKey, bassFingerprint, tuning]);

  // ── LEGACY P17 AUTO-REFRESH (Room Designer open boundary) ────────────────
  // A saved publication from before the coverage-window P17 method stores a
  // scored P17 level with no windowLevel basis marker. Its design fingerprint
  // can still match the current design, so the durable read returns it as
  // Current and the user is shown stale "earlier variance basis" evidence.
  //
  // When the caller passes the durable publication AND it is legacy AND the
  // current RP22 preflight is ready, fire ONE republish through the existing
  // canonical engine → publish path above. The fingerprint is not altered and
  // no P17-only calculator is created: the full assessment is republished.
  //
  // `legacyRefreshFiredRef` records the exact publication key a legacy refresh
  // was initiated for, so the bypass fires at most once per (version,
  // fingerprint). After the fresh publication lands the durable read returns a
  // non-legacy publication, this flag stays false on the next reopen, and the
  // normal same-fingerprint guard prevents any further churn.
  const legacyRefreshFiredRef = useRef(null);
  useEffect(() => {
    if (!projectId || !versionId || !engineeringFingerprint) return;
    if (!durablePublication) return;
    if (!preflight.ready) return;
    if (!isLegacyP17Publication(durablePublication)) return;
    const key = `${projectId}::${versionId}::${engineeringFingerprint}`;
    if (legacyRefreshFiredRef.current === key) return;
    legacyRefreshFiredRef.current = key;
    // `publish` clears the same-fingerprint idempotency guard and bumps the
    // retry sequence, which re-runs the main publication effect through the
    // existing publishEngineering path. It publishes nothing itself.
    publish();
  }, [projectId, versionId, engineeringFingerprint, durablePublication, preflightKey, preflight.ready]);

  useEffect(() => {
    if (!projectId || !versionId) return undefined;
    return registerEngineeringPublishTrigger(projectId, versionId, publish);
  }, [projectId, versionId, publish]);

  const reopen = preflight.ready && verifiedReopen.current?.publicationKey === publicationKey
    && verifiedReopen.current.currentIdentity.inputsFingerprint === inputsFingerprint
    ? verifiedReopen.current : null;
  return { preflight, attempt, fingerprint: engineeringFingerprint, bassFingerprint, publish, reopen };
}

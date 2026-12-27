/**
 * useReportSnapshot
 * -----------------
 * The saved-report lifecycle for ONE report type on ONE project version:
 * load the saved report, save it when it is first generated, and mark it stale
 * (without blanking it) when the design moves on afterwards.
 *
 * Rules
 *   - First generation saves the report against the project version.
 *   - Regeneration overwrites that same saved report.
 *   - A saved report that is out of date is NEVER overwritten automatically: it
 *     stays visible until the dealer chooses Regenerate.
 *   - Staleness is decided only from fingerprints that are readable on both
 *     sides, so an unreadable input never manufactures a false "out of date".
 *
 * Read/write only — no engineering value is computed, copied or re-graded here.
 */

import { documentEditingFields } from '@/components/state/documentEditingAuthority';
import { readSharedProjectReportRows } from './sharedProjectReportRead';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { base44 } from '@/api/base44Client';
import { isSharedProject } from '@/components/state/sharedProjectStore';
import { readProjectVersionRecord, readProjectRecord } from '@/components/state/projectReadCache';
import captureReportProposalSource from './captureReportProposalSource';
import { engineeringEntity } from '@/components/state/engineeringEntityAccess';
import { publishSavedReportFingerprint } from './useSavedReportFingerprint';
import { readStoredEvidence, validateReportEvidence } from './reportEvidenceAuthority';
import { buildParityRecord, checkReportEvidenceParity } from './reportEvidenceParity';
import { loadReportSnapshot, saveReportSnapshot } from './reportSnapshotStore';
import { auditFinalReportAuthority } from './finalReportAuthorityGate';
import { readReportBass } from './reportPreparationRecovery';
import { hydrateCompletedBassAuthority, getCompletedBassAuthority } from '@/components/room/bass/completedBassResultStore';
import { applyRestoredBassAuthority, assessRestoredBassAuthorityCurrentness } from '@/components/engineering/restoredBassOverlay';
import { buildDurableSnapshot, fetchDurablePublication } from '@/components/engineering/versionedEngineeringAuthority';
import { auditReportSaveAuthority } from '@/components/engineering/publicationGateAuthority';
import { resolveIssuedDocumentAccountId } from '@/components/library/issuedDocument/issuedDocumentOwnership';
import { matchesSavedGeometry } from '@/components/engineering/savedGeometryAuthority';
import { isProjectReportType } from '@/components/report/projectReport/projectReportIdentity';
import { detectConflictingBassRecords } from './conflictingBassRecordCheck';
import { ensureSpeakerDesignForVersion } from '@/components/report/speakerDesign/ensureSpeakerDesignForVersion';
import {
  REPORT_SNAPSHOT_STATUS,
  buildSavedSourceFingerprints,
  buildSnapshotRecord,
  buildSourceFingerprints,
  resolveSnapshotStatus,
  shouldRefreshEvidence,
} from './reportSnapshotAuthority';

/** The object's own keys, minus the ones stated as nothing at all. */
function definedOnly(source) {
  if (!source || typeof source !== 'object') return {};
  return Object.fromEntries(
    Object.entries(source).filter(([, value]) => value !== null && value !== undefined),
  );
}

export function useReportSnapshot({
  projectId = null,
  versionId = null,
  accountId = null,
  reportType = null,
  currentFingerprints = null,
  // The version's publication moved past the saved report for presentation only
  // (designIdentityComparison), so the design itself is unchanged.
  samePhysicalDesign = null,
  payload = null,
  reportSource = null,
  ready = false,
}) {
  const { user } = useAuth();
  const [saved, setSaved] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const autoSaveKeyRef = useRef(null);
  const mountedRef = useRef(true);
  // Whether this report's evidence snapshot passed its parity check. A report
  // whose evidence disagrees with what the report itself shows is still saved,
  // but is never proposal-ready.
  const [evidenceIncomplete, setEvidenceIncomplete] = useState(false);
  const [evidenceMismatches, setEvidenceMismatches] = useState([]);
  // Why a report snapshot may not be written: no durable engineering publication
  // for this version. Blocked reports say so instead of pretending to be current.
  const [publicationBlocked, setPublicationBlocked] = useState(null);
  // Why the report record could not be written. The report on screen is not a
  // saved report until the database has accepted the record, so a write that
  // produced nothing is stated plainly instead of being swallowed.
  const [saveFailure, setSaveFailure] = useState(null);

  const inFlight = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const fingerprintKey = JSON.stringify(buildSourceFingerprints(currentFingerprints));
  const currentFp = useMemo(
    () => buildSourceFingerprints(currentFingerprints),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fingerprintKey],
  );

  // ── Load the saved report ───────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;

    if (!projectId || !versionId || !reportType) {
      setSaved(null);
      setLoading(false);
      return undefined;
    }

    setLoading(true);
    // The selection is authority-aware: the row frozen against the authority this
    // version holds NOW outranks any newer duplicate that is stale or incomplete,
    // so the report on screen is the canonical report everywhere.
    loadReportSnapshot({
      projectId, versionId, reportType,
      currentFingerprint: currentFp.engineeringFingerprint,
      readRows: reportType === 'project' && isSharedProject(projectId) ? readSharedProjectReportRows : null,
    })
      .then((row) => { if (!cancelled) setSaved(row || null); })
      .catch((error) => {
        if (!cancelled) {
          // A saved report that cannot be read must never block the report.
          console.warn('[reportSnapshot] read failed:', error?.message || error);
          setSaved(null);
        }
      })
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
    // The durable authority is read with the selection: when it arrives, the
    // canonical row for this version and report type is resolved again.
  }, [projectId, versionId, reportType, currentFp.engineeringFingerprint]);

  const resolution = useMemo(
    () => resolveSnapshotStatus({
      saved,
      currentFingerprints: currentFp,
      presentationOnlyMove: samePhysicalDesign === true,
    }),
    [saved, currentFp, samePhysicalDesign],
  );

  const persist = useCallback(async () => {
    if (!projectId || !versionId || !reportType || !payload) return null;

    if (inFlight.current) return null;
    inFlight.current = true;
    setSaving(true);
    setSaveFailure(null);
    setPublicationBlocked(null);
    let stage = 'read';
    const stop = (kind, reason) => {
      console.warn('[reportSnapshot] stopped', kind, projectId, versionId);
      if (mountedRef.current) setSaveFailure({ kind, reason });
    };
    try {
      // Read the three independent records together. Reuse the current project
      // for account resolution, never a frozen report's ownership fields.
      const [version, room, durableRead] = await Promise.all([
        isSharedProject(projectId) ? readProjectVersionRecord(versionId, { force: true })
          : base44.entities.ProjectVersion.get(versionId),
        readProjectRecord(projectId, { force: true }),
        fetchDurablePublication(projectId, versionId, { force: true }),
      ]);
      stage = 'changed';
      if (version?.id !== versionId || version.project_id !== projectId) throw new Error('Report version does not belong to this project.');

      // ── DURABLE AUTHORITY GATE ───────────────────────────────────────────
      // A report snapshot may only exist when the engineering assessment has
      // been durably published for this version. Read at generation time (not
      // from any browser store), so a design calculated in this session but
      // never saved can never produce a report that claims to be current.

      const saveGate = auditReportSaveAuthority(durableRead, {
        versionName: version.version_name || null,
      });
      if (!saveGate.allowed) {
        if (mountedRef.current) {
          setPublicationBlocked(saveGate.reason);
          stop('assessment', saveGate.reason);
        }
        console.warn('[reportSnapshot] generation blocked:', saveGate.reason);
        return null;
      }
      if (!room || !matchesSavedGeometry(projectId, versionId, version, durableRead.publication?.report_snapshot, room)
          || (version.published_fingerprint && version.published_fingerprint !== durableRead.publication?.engineering_fingerprint)) {
        throw new Error('The saved design changed. Check its current engineering before creating the report.');
      }
      const finalGate = auditFinalReportAuthority(durableRead.publication);
      if (!finalGate.allowed) {
        if (mountedRef.current) {
          setPublicationBlocked(finalGate.reason);
          stop('assessment', finalGate.reason);
        }
        return null;
      }
      const publication = durableRead.publication;
      stage = 'read';
      const bass = await readReportBass({
        projectId, versionId, read: getCompletedBassAuthority, hydrate: hydrateCompletedBassAuthority,
      });
      const caches = await engineeringEntity('ProjectAnalysisCache', projectId, versionId)
        .filter({ project_id: projectId, version_id: versionId }, '-updated_date', 100);
      // The "current" pointer is the one the active version's publication
      // designates: the bass fingerprint named by the publication's provenance.
      // Historical cache rows retain their own fingerprints from when they were
      // current — they are not competing current authorities, only preserved
      // evidence. The safeguard still rejects a genuine conflict: two rows
      // BOTH claiming the publication's bass fingerprint as their current
      // pointer with status "complete" is a real conflict.
      const publicationBassFp = publication.provenance?.bass_fingerprint || null;
      // Among cache rows claiming the publication's bass fingerprint as their
      // current pointer, every row must carry the SAME completed contract. Two
      // rows with the same current_fingerprint but different (or missing)
      // completed contracts is a genuine conflict — the publication can only
      // point at one authoritative result. Historical rows with a different
      // current_fingerprint are preserved evidence and never compete here.
      if (!Array.isArray(caches) || caches.length >= 100) throw new Error('The complete set of saved bass results could not be checked.');
      const bassConflict = detectConflictingBassRecords(caches, publicationBassFp);
      if (!publicationBassFp
        || publicationBassFp !== bass?.currentFingerprint
        || bassConflict.noCurrent
        || bassConflict.conflict
        || !assessRestoredBassAuthorityCurrentness(bass).current) {
        if (mountedRef.current) {
          setPublicationBlocked(bassConflict.conflict
            ? 'Final report blocked: conflicting completed bass contracts found for the current fingerprint.'
            : 'Final report blocked: durable current bass pointer does not match the restored authority.');
          stop(bassConflict.conflict ? 'conflict' : bass?.status === 'error' ? 'read' : 'bass',
            'The saved report does not match the published engineering assessment for this version.');
        }
        return null;
      }
      stage = 'evidence';
      const frozen = buildDurableSnapshot({ projectId, versionId, publication });
      const summary = applyRestoredBassAuthority(frozen.engineeringSummary, {
        projectId, versionId, completedBassAuthority: bass,
      });
      if (mountedRef.current) setPublicationBlocked(null);
      const savedFingerprints = {
        engineeringFingerprint: publication.engineering_fingerprint,
        calculationFingerprint: bass.currentFingerprint,
      };
      const captured = captureReportProposalSource({
        projectId, versionId,
        engineeringSummary: summary,
        seatingPublication: publication,
        project: publication.report_snapshot.report_project,
        // The saved version record, so the capture merges THIS version's design
        // over the project exactly as the Project Report authority does.
        version,
        presentation: frozen,
        reportType,
        sourceFingerprint: savedFingerprints,
      });
      if (!captured) throw new Error('The report evidence is not ready to save.');

      // ── PARITY, before the evidence is marked proposal-ready ──
      // The evidence is compared against what this report actually shows: every
      // visible parameter value, every Products Selected row and every viewing
      // value. A mismatch never fails the report — it is logged, the evidence is
      // stored with proposal_ready = false, and the report is shown as incomplete
      // for proposal use, so a proposal can never read evidence the report itself
      // does not state.
      const { reportEvidence, ...proposalSource } = captured;
      const parity = checkReportEvidenceParity({ evidence: reportEvidence, captured, reportType });
      if (!parity.passed) {
        console.warn('[reportEvidence] parity check failed:', {
          reportType,
          missing: parity.missing,
          mismatches: parity.mismatches,
        });
      }
      const evidence = reportEvidence
        ? { ...reportEvidence, proposal_ready: parity.passed === true }
        : null;

      // ── THE ACCOUNT THE REPORT IS FILED UNDER ────────────────────────────
      // The parent PROJECT's own account, read from the project record itself.
      // It is never taken from the report's own frozen payload — that carries no
      // ownership — and never from the signed-in user. This is the same
      // ownership rule the issued-document path already stores under, so a saved
      // report is filed exactly where its project belongs.
      const owningAccountId = await resolveIssuedDocumentAccountId({
        projectId,
        accountId,
        readProject: isSharedProject(projectId)
          ? async () => ({ account_id: version.account_id })
          : async () => room,
      });

      const refreshing = !!saved?.id && saved.status !== REPORT_SNAPSHOT_STATUS.STALE && !readStoredEvidence(saved);
      const record = buildSnapshotRecord({
        projectId,
        versionId,
        accountId: owningAccountId,
        reportType,
        sourceFingerprints: savedFingerprints,
        generatedBy: user?.full_name || user?.email || null,
        payload: {
          ...payload,
          proposalSource,
          reportEvidence: evidence,
          evidence_parity: buildParityRecord(parity),
          // Preserve the existing accepted Design Intent so a re-save or
          // regenerate does not lose the narrative written by
          // generateReportDesignIntent. The narrative is replaced only by an
          // explicit new accepted narrative, never by a report snapshot save.
          design_intent: saved?.payload?.design_intent || null,
        },
      });
      // A report that already exists and carries no evidence is REFRESHED, not
      // regenerated: its evidence is added to the report that is already saved,
      // so its own generation time, author and status are preserved untouched.
      if (refreshing) {
        record.generated_at = saved.generated_at ?? record.generated_at;
        record.generated_by = saved.generated_by ?? record.generated_by;
        record.status = saved.status ?? record.status;
        record.status_reason = saved.status_reason ?? record.status_reason;
        record.status_updated_at = saved.status_updated_at ?? record.status_updated_at;
      }
      stage = 'write';
      const written = reportType === 'project' && isSharedProject(projectId)
        ? (await base44.functions.invoke('saveSharedReportSnapshot', {
            project_id: projectId, version_id: versionId, record,
            context_revision: new URLSearchParams(window.location.search).get('ctxRev'),
            ...documentEditingFields(projectId),
          })).data?.snapshot
        : await saveReportSnapshot({
        existing: saved,
        record,
        // The authority the report is being generated from: the write boundary
        // resolves the same canonical row this page is showing.
        currentFingerprint: savedFingerprints.engineeringFingerprint,
      });
      // The write is only a save once the database has accepted the record. A
      // write that returned no stored record is a failure, never a success.
      if (written?.id && (written.status === REPORT_SNAPSHOT_STATUS.STALE ||
          written.source_fingerprints?.engineeringFingerprint !== savedFingerprints.engineeringFingerprint)) {
        stop('evidence', 'The refreshed report was not accepted.');
        return null;
      }
      if (!written?.id) throw new Error('The saved report was not confirmed by the database.');
      if (mountedRef.current) {
        setSaved(written);
        setSaveFailure(null);
        // This report has just been written: the saved-report fingerprint is
        // re-resolved, so the document renders from the authority it was frozen
        // against from here on.
        publishSavedReportFingerprint();
        setEvidenceIncomplete(!parity.passed);
        setEvidenceMismatches([...parity.mismatches, ...parity.missing.map((field) => ({ area: field }))]);
      }
      // A saved PROJECT Report brings the same version's Speaker Design PDF with
      // it: the schedule is created and stored from the saved version's own
      // authority, through the one pipeline every path shares. It runs after the
      // report save so the designer is never blocked, and it reuses a matching
      // stored PDF instead of duplicating one. Only the Project Report owns the
      // companion schedule — the Technical Report is its own document.
      if (isProjectReportType(reportType) && written?.id && !isSharedProject(projectId)) {
        void ensureSpeakerDesignForVersion({
          projectId,
          versionId,
          engineeringFingerprint: savedFingerprints.engineeringFingerprint || null,
        });
      }
      return written;
    } catch (error) {
      const reason = error?.message || String(error);
      console.warn('[reportSnapshot] save failed:', reason);
      const status = error?.response?.status ?? error?.status;
      stop(status === 401 || status === 403 ? 'access' : status === 409 ? 'changed' : stage, reason);
      return null;
    } finally {
      inFlight.current = false;
      if (mountedRef.current) setSaving(false);
    }
  }, [projectId, versionId, accountId, reportType, currentFp, payload, reportSource, saved, user?.full_name, user?.email]);

  // ── Save on first generation only ───────────────────────────────────────
  // A stale saved report is left exactly as it is: keeping it visible and
  // marking it out of date is the point. Regenerate is the only overwrite path.
  //
  // The save waits for the project record the evidence capture reads. Waiting is
  // what makes a freshly generated report Current for proposal generation on the
  // SAME visit: saving without it would write a snapshot with no proposalSource
  // and leave the report reading as one that must be opened again.
  useEffect(() => {
    if (saveFailure || saving || loading || !ready || !payload || !projectId || !versionId || !reportType) return;
    // A report that has no snapshot is saved; a report that exists, is CURRENT
    // and carries no evidence gets that evidence written once, in place. A
    // report the project has moved past is never written automatically.
    if (!shouldRefreshEvidence({
      saved,
      status: resolution.status,
      hasEvidence: !!readStoredEvidence(saved),
    })) return;
    if (!reportSource?.project) return;

    const key = `${projectId}::${versionId}::${reportType}::${readStoredEvidence(saved) ? 'evidence' : 'save'}`;
    if (autoSaveKeyRef.current === key) return;
    autoSaveKeyRef.current = key;
    persist().then((written) => {
      // A save that produced no record leaves the one-shot gate UNCONSUMED, so a
      // failed attempt is never mistaken for a completed one.
      if (!written?.id && mountedRef.current && autoSaveKeyRef.current === key) {
        autoSaveKeyRef.current = null;
      }
    });
  }, [saveFailure, saving, loading, ready, payload, projectId, versionId, reportType, resolution.status, currentFp.engineeringFingerprint, reportSource, persist, saved]);

  // Evidence refresh uses the version's durable publication in persist().
  // Historical proposalSource is never an authority recovery path.

  // The evidence this report carries, and whether a proposal may read it. Read
  // from the SAVED report itself, so a report whose parity check failed shows as
  // incomplete the moment it is opened — not only after a save in this session.
  const storedEvidence = readStoredEvidence(saved);
  // The evidence states the design it was frozen against. While the version's
  // publication has moved past this report for presentation only
  // (designIdentityComparison), its own frozen authority IS the design, so the
  // evidence is judged against it rather than against a wording revision.
  const frozenAuthorityFingerprint = saved?.source_fingerprints?.engineeringFingerprint || null;
  const evidenceBasisFingerprint = samePhysicalDesign === true && frozenAuthorityFingerprint
    ? frozenAuthorityFingerprint
    : currentFp.engineeringFingerprint;
  const storedValidation = validateReportEvidence(storedEvidence, reportType, {
    projectId, versionId, snapshotFingerprint: frozenAuthorityFingerprint,
    sourceFingerprint: evidenceBasisFingerprint,
  });
  const evidenceIncompleteNow = saved ? !storedValidation.complete : evidenceIncomplete;

  return {
    saved,
    status: evidenceIncompleteNow && resolution.status === REPORT_SNAPSHOT_STATUS.CURRENT
      ? 'incomplete' : resolution.status,
    changedKeys: resolution.changedKeys,
    generatedAt: resolution.generatedAt,
    generatedBy: resolution.generatedBy,
    loading,
    saving,
    // The report's own evidence snapshot, and whether it may be used by a
    // proposal. A report whose parity check failed is still saved and fully
    // visible here — it is simply never proposal-ready.
    evidence: storedEvidence,
    evidenceIncomplete: evidenceIncompleteNow,
    evidenceMismatches: [...evidenceMismatches, ...storedValidation.missing.map(field => ({ area: field + ' is missing' }))],
    // Set when the report could not be saved because the engineering assessment
    // has not been durably published for this version.
    publicationBlocked,
    // True when no report record was written, with the plain reason behind it.
    // The report on screen is a draft until this is false.
    saveFailed: !!saveFailure,
    saveFailureKind: saveFailure?.kind || null,
    saveBlockedReason: saveFailure?.reason || null,
    regenerate: persist,
  };
}

export default useReportSnapshot;
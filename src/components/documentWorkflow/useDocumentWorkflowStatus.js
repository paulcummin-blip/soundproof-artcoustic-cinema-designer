import { subscribeDurablePublication } from '@/components/engineering/versionedEngineeringAuthority';
import { isSharedProject } from '@/components/state/sharedProjectStore';
import { readIssuedFile } from '@/components/library/issuedDocument/issuedDocumentActions';
import { readSharedIssuedDocuments } from '@/components/library/issuedDocument/sharedIssuedDocuments';
/**
 * useDocumentWorkflowStatus
 * --------------------------
 * React hook that reads a project's stored ProjectAssetExport records, the
 * active version's published engineering fingerprint, and the Speaker Design
 * in-session generation signal, and resolves the coordinated document workflow
 * status for one design version.
 *
 * The stored export records and the version's published fingerprint are the
 * durable authorities: a document is Ready only when its file-backed record
 * exists for this version with a matching engineering fingerprint. This
 * survives reload.
 *
 * The Speaker Design in-session signal (speakerDesignGenerationStatus) is read
 * alongside the stored records so the panel can show "Generating…" while a
 * creation is in flight, before the record has landed.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import {
  isPreparingSpeakerDesign,
  getSpeakerDesignGenerationError,
  subscribeSpeakerDesignGenerationStatus,
} from '@/components/report/speakerDesign/speakerDesignGenerationStatus';
import { resolveWorkflowStatus } from './documentWorkflowStatus';
import { readPublicationMap } from '@/components/engineering/readPublicationMap';
import { subscribeIssuedExportStored } from '@/components/library/issuedExportSignal';
import { subscribeReportSourceStored } from '@/components/proposal/sourceAuthority/reportSourceSignal';
import { buildFreshnessReason, identifyDesignChanges } from './documentFreshnessReason';
import { EQUIVALENCE, WORKFLOW_STATE } from './documentWorkflowStatus';
import { reportClientFailure } from '@/components/systemHealth/clientExperienceMonitor';

const asItems = (page) => (Array.isArray(page) ? page : (page?.items || []));

const TECHNICAL_REPORT_TYPE = 'project';
const SPEAKER_DESIGN_TYPE = 'speaker_design';

/**
 * Compute BOTH the human-readable freshness reason AND the canonical
 * equivalence verdict for each stored document whose source fingerprint
 * differs from the version's current publication.
 *
 * The publications are looked up from the ProjectAnalysisCache's
 * engineering_publications map, keyed by fingerprint. The equivalence verdict
 * (EQUIVALENCE) is what the workflow status uses to decide Ready vs Outdated
 * vs Verification unavailable, from the SAME two publications the reason is
 * built from:
 *   - identifyDesignChanges returns []  → EQUIVALENT (Ready)
 *   - returns a non-empty list          → MATERIALLY_CHANGED (Outdated, reason)
 *   - returns null (a publication unavailable) → UNKNOWN (Verification unavailable)
 */
function computeFreshnessAndEquivalence({ exports, versionId, versionFingerprint, analysisCache }) {
  const publications = (analysisCache?.engineering_publications && typeof analysisCache.engineering_publications === 'object')
    ? analysisCache.engineering_publications
    : null;
  const empty = { reasons: {}, equivalences: {} };
  if (!publications || !versionFingerprint) return empty;
  const currentPublication = publications[versionFingerprint] || null;
  if (!currentPublication) return empty;
  const reasons = {};
  const equivalences = {};
  const documentTypes = [TECHNICAL_REPORT_TYPE, SPEAKER_DESIGN_TYPE, 'proposal'];
  for (const documentType of documentTypes) {
    const record = exports.find((entry) => {
      if (entry?.version_id !== versionId) return false;
      const type = documentType === 'proposal'
        ? ['proposal', 'system_design_summary'].includes(entry?.document_type) ? 'proposal' : null
        : entry?.document_type;
      if (type !== documentType) return false;
      return !!(entry?.file_uri || entry?.file_url);
    });
    if (!record) continue;
    const savedFingerprint = record.source_fingerprints?.engineeringFingerprint || null;
    if (!savedFingerprint || savedFingerprint === versionFingerprint) continue;
    const savedPublication = publications[savedFingerprint] || null;
    const changes = identifyDesignChanges(savedPublication, currentPublication);
    equivalences[documentType] = changes == null
      ? EQUIVALENCE.UNKNOWN
      : (changes.length === 0 ? EQUIVALENCE.EQUIVALENT : EQUIVALENCE.MATERIALLY_CHANGED);
    reasons[documentType] = buildFreshnessReason({
      savedPublication,
      currentPublication,
      documentType,
    });
  }
  return { reasons, equivalences };
}

export function useDocumentWorkflowStatus({ projectId = null, versionId = null } = {}) {
  const [exports, setExports] = useState([]);
  const [engineeringFingerprint, setEngineeringFingerprint] = useState(null);
  const [analysisCache, setAnalysisCache] = useState(null);
  // Never expose the last project's counts during the render before the new effect.
  const [settledRead, setSettledRead] = useState(null);
  const [tick, setTick] = useState(0);
  const loading = !!projectId && (settledRead?.projectId !== projectId ||
    settledRead?.versionId !== versionId || settledRead?.tick !== tick);
  const [verificationError, setVerificationError] = useState(null);
  const readInFlight = useRef(false);
  const currentPublicationRead = useRef(null);
  // True once a first read for this project has settled: later reads are re-checks.
  const checkedOnce = useRef(false);

  // Read stored exports, the version's published fingerprint, and the
  // ProjectAnalysisCache record whose engineering_publications map holds the
  // frozen design facts for both the saved and current publications.
  useEffect(() => {
    if (!projectId) {
      readInFlight.current = false;
      checkedOnce.current = false;
      setVerificationError(null);
      setExports([]);
      setEngineeringFingerprint(null);
      setAnalysisCache(null);
      setSettledRead(null);
      return;
    }
    let cancelled = false;
    readInFlight.current = true;
    setSettledRead(null);
    setVerificationError(null);
    (async () => {
      try {
        const shared = isSharedProject(projectId) && versionId
          ? await readSharedIssuedDocuments(projectId, versionId)
          : null;
        const [exportPage, versionPage] = shared
          ? [shared.items, [{ id: versionId, published_fingerprint: shared.published_fingerprint }]]
          : await Promise.all([
          base44.entities.ProjectAssetExport.filter(
            { project_id: projectId },
            { sort: '-exported_at', limit: 200 },
          ),
          base44.entities.ProjectVersion.filter(
            { project_id: projectId },
            { sort: 'version_number', limit: 20 },
          ),
        ]);
        if (cancelled) return;
        setExports(asItems(exportPage));
        const versions = asItems(versionPage);
        const version = versionId
          ? versions.find((v) => v?.id === versionId)
          : versions[0] || null;
        const fingerprint = version?.published_fingerprint || null;
        setEngineeringFingerprint(fingerprint);
        // The engineering_publications map carries the frozen report facts for
        // each published fingerprint, so the freshness reason can be computed
        // from the actual design rather than the fingerprint mismatch alone.
        if (version?.id && fingerprint) {
          try {
            // Read only the three historical documents whose frozen facts the
            // comparison consumes. The list is already ordered by issue date.
            const byType=new Map();
            for(const entry of asItems(exportPage)){
              if(entry?.version_id!==version.id || !(entry.file_uri || entry.file_url))continue;
              const type=entry.document_type==='system_design_summary'?'proposal':entry.document_type;
              if(!['project','speaker_design','proposal'].includes(type)||byType.has(type))continue;
              byType.set(type,entry.source_fingerprints?.engineeringFingerprint);
            }
            const savedFingerprints = [...byType.values()];
            const missing = new Set();
            const publications = await readPublicationMap(projectId, version.id, [fingerprint, ...savedFingerprints], { force: tick > 0,
              onMissingHistory: prior => missing.add(prior),
              onCurrentRead: read => { if (!cancelled) currentPublicationRead.current = read; },
            });
            let history = [];
            if (!cancelled && missing.size) {
              const { data } = await readIssuedFile({
                project_id: projectId, version_id: version.id, purpose: 'issued_history',
              });
              if (data?.published_fingerprint === fingerprint && Array.isArray(data.history)) {
                history = data.history.filter(item => missing.has(item?.engineering_fingerprint));
              }
            }
            if (!cancelled) setAnalysisCache(publications ? {
              projectId, versionId, history, engineering_publications: publications,
            } : null);
          } catch (error) {
            if (!cancelled) {
              setAnalysisCache(null);
              setEngineeringFingerprint(null);
              const httpStatus = Number(error?.response?.status || error?.status || 0);
              setVerificationError(['DESIGN_CHANGED','ownership_conflict','selection_conflict','incomplete','missing','pointer_changed','unverified'].includes(error?.code)
                ? error.code : httpStatus
                ? `The saved engineering evidence could not be loaded (HTTP ${httpStatus}). Retry when access is restored.`
                : 'The saved engineering evidence request failed. Check your connection and retry.');
            }
          }
        } else {
          setAnalysisCache(null);
        }
      } catch (err) {
        console.warn('[useDocumentWorkflowStatus] read failed:', err);
        if (!cancelled) {
          setExports([]);
          setEngineeringFingerprint(null);
          setAnalysisCache(null);
          const httpStatus = Number(err?.response?.status || err?.status || 0);
          setVerificationError(httpStatus
            ? `The document or version records could not be loaded (HTTP ${httpStatus}). Retry verification.`
            : 'The document or version records could not be loaded. Check your connection and retry.');
        }
      } finally {
        if (!cancelled) {
          readInFlight.current = false;
          currentPublicationRead.current = null;
          checkedOnce.current = true;
          setSettledRead({ projectId, versionId, tick });
        }
      }
    })();
    return () => { cancelled = true; };
  }, [projectId, versionId, tick]);

  // A new publication can settle after this panel first checked the saved
  // version. Re-read through its authorities on that signal, never infer ready.
  useEffect(() => {
    if (!projectId || !versionId) return;
    return subscribeDurablePublication(projectId, versionId, recoveredRead => {
      // This panel already awaits the very same recovered promise. Only
      // other readers and actual publication changes need a fresh lookup.
      if (recoveredRead && currentPublicationRead.current === recoveredRead) return;
      setTick(value => value + 1);
    });
  }, [projectId, versionId]);

  // Re-read when a Speaker Design generation completes (the record lands).
  useEffect(() => {
    return subscribeSpeakerDesignGenerationStatus(() => setTick((t) => t + 1));
  }, []);

  useEffect(() => {
    const refresh = () => setTick((t) => t + 1);
    const offExport = subscribeIssuedExportStored((id) => { if (id === projectId) refresh(); });
    const offSource = subscribeReportSourceStored((entry) => {
      if (entry.projectId === projectId && (!entry.versionId || entry.versionId === versionId)) refresh();
    });
    return () => { offExport(); offSource(); };
  }, [projectId, versionId]);

  const speakerDesignGenerating = isPreparingSpeakerDesign(projectId, versionId);
  const speakerDesignError = getSpeakerDesignGenerationError(projectId, versionId);

  const { reasons: freshnessReasons, equivalences } = computeFreshnessAndEquivalence({
    exports,
    versionId,
    versionFingerprint: engineeringFingerprint,
    analysisCache,
  });

  const status = resolveWorkflowStatus({
    exports,
    versionId,
    engineeringFingerprint,
    speakerDesignGenerating,
    speakerDesignError,
    verifiedHistory: !loading && !verificationError && analysisCache?.projectId === projectId &&
      analysisCache?.versionId === versionId ? analysisCache.history : [],
    freshnessReasons,
    equivalences,
  });

  // A manual retry re-runs the stored-record + publication read without
  // regenerating any document. Used by a Verification-unavailable card to
  // re-attempt verification once the underlying publication read is available.
  const retry = useCallback(() => {
    // Do not cancel a pending successful read and start the same large request
    // again. A settled failure always gets a fresh SDK request on retry.
    if (readInFlight.current) return;
    readInFlight.current = true;
    setTick((t) => t + 1);
  }, []);

  // System Health: a document that is Verification unavailable is an
  // unexpected verification failure (a frozen publication is missing, so the
  // document's validity cannot be established). It is NOT a legitimate
  // Outdated state, so it is reported once per project+version+document so the
  // admin can see the document identities and fingerprints involved. A
  // legitimate Outdated state is never reported here.
  const reportedVerificationFailures = useRef(new Set());
  useEffect(() => {
    if (!projectId || !versionId || loading || verificationError) return;
    const steps = [
      ['technical_report', status.technicalReport],
      ['speaker_design', status.speakerDesign],
      ['proposal', status.clientProposal],
    ];
    for (const [docType, step] of steps) {
      if (!step || step.state !== WORKFLOW_STATE.VERIFICATION_UNAVAILABLE) continue;
      const key = [projectId,versionId,step.record?.source_fingerprints?.engineeringFingerprint,engineeringFingerprint].join(':');
      if (reportedVerificationFailures.current.has(key)) continue;
      reportedVerificationFailures.current.add(key);
      reportClientFailure({
        code: 'REPORT_EVIDENCE_READ_FAILED',
        operation: 'document-workflow-verification',
        projectId,
        versionId,
        detail: verificationError || `${docType} frozen source facts are unavailable for comparison with the current publication.`,
        document_type: docType,
        saved_fingerprint: step.record?.source_fingerprints?.engineeringFingerprint || null,
        current_fingerprint: engineeringFingerprint || null,
      });
    }
  }, [projectId, versionId, loading, status.technicalReport, status.speakerDesign, status.clientProposal, engineeringFingerprint, verificationError]);

  // A failed record read is unknown, never evidence that no document exists.
  const resolvedStatus = verificationError && !engineeringFingerprint ? {
    ...status,
    proposalAvailable: false,
    ...Object.fromEntries(['technicalReport', 'speakerDesign', 'clientProposal'].map((key) => [key, {
      ...status[key], state: WORKFLOW_STATE.VERIFICATION_UNAVAILABLE,
    }])),
  } : status;
  const currentIssueFingerprint = !loading && !verificationError &&
    analysisCache?.projectId === projectId && analysisCache.versionId === versionId &&
    analysisCache.engineering_publications?.[engineeringFingerprint] ? engineeringFingerprint : null;
  return { loading, checked: checkedOnce.current, retry, verificationError, designChanged:verificationError==='DESIGN_CHANGED', currentIssueFingerprint, ...resolvedStatus };
}

export default useDocumentWorkflowStatus;
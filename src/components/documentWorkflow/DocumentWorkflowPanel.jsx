import { imageLibraryPath } from '@/components/library/libraryNavigation';
/**
 * DocumentWorkflowPanel
 * ---------------------
 * The coordinated document workflow for v2 projects: three numbered steps
 * shown in the Room Designer header.
 *
 * Layout (visual hierarchy refinement — no logic change):
 *
 *   1a + 1b  — a two-column row of compact document cards. Each card carries
 *              its own status badge and a prominent Create / Update / Retry
 *              action sitting directly under the document it creates.
 *              Technical Report is the primary (solid dark-green) action;
 *              Speaker Design is the secondary (outlined dark-green) action.
 *   2         — a full-width card. Not Available until 1a and 1b are Created,
 *              then Create Client Proposal becomes the prominent action.
 *              Once Created, collapses to a compact status row with Open.
 *   Images    — a compact row with the actual image count and Manage / Upload.
 *
 * A step that has not been created shows no badge: its creation button is
 * enabled only for a complete installed 5.1+ system with complete, current
 * engineering evidence (useDocumentCreationReadiness), and is otherwise greyed
 * out. Other steps show Creating…, Created, Outdated or Failed. A document is
 * Created only when its stored file exists and can be accessed after reload.
 *
 * For legacy projects, the existing header buttons are used instead (this
 * panel is not rendered).
 */
import { useNavigate } from 'react-router-dom';
import React from 'react';
import { FileText, Speaker, Presentation, ChevronRight, Image as ImageIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { buildReportRendererUrl } from '@/components/report/technical/technicalReportIssuance';
import { isSharedProject } from '@/components/state/sharedProjectStore';
import { ensureSpeakerDesignForVersion } from '@/components/report/speakerDesign/ensureSpeakerDesignForVersion';
import { openIssuedDocument, downloadIssuedDocument } from '@/components/library/issuedDocument/issuedDocumentActions';
import { resolveSavedDesignContext } from '@/components/adi/designContext/resolveSavedDesignContext';
import { useAuth } from '@/lib/AuthContext';
import { WORKFLOW_STATE, WORKFLOW_STEP, resolveStepDisplayLabel, NOT_AVAILABLE_LABEL } from './documentWorkflowStatus';
import { useProjectImageCount } from './useProjectImageCount';
import { useMissingSelectionRecovery } from './useMissingSelectionRecovery';
import { useResultsRecovery } from './useResultsRecovery';
import { RESULTS_MESSAGE, RESULTS_NOTICE } from './resultsNotice';
import { useDocumentPreparation } from './useDocumentPreparation';
import { useDocumentCreationReadiness } from './useDocumentCreationReadiness';
import { useDocumentDownloadStatus } from './useDocumentDownloadStatus';
import DocumentCard from './DocumentCard';
import ReportPhotoPicker from './ReportPhotoPicker';
import { createProposalPath } from '@/components/proposal/proposalRoutes';

/**
 * UploadedImagesRow — a compact row showing the project's uploaded image
 * count and a "Manage / Upload Images" action. Not a document stage.
 */
function UploadedImagesRow({ count, loading, onManage }) {
  const countText = loading
    ? 'Loading…'
    : count == null
      ? ''
      : count === 0
        ? 'No images yet'
        : count === 1
          ? '1 image'
          : `${count} images`;
  return (
    <div className="rounded-lg border border-[#E2DED7] bg-white px-3 py-2 flex items-center gap-2 min-w-0">
      <ImageIcon className="w-4 h-4 shrink-0" style={{ color: '#213428' }} />
      <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#1B1A1A]">Uploaded Images</span>
      {countText && (
        <span className="text-[11px] text-[#625143] truncate">{countText}</span>
      )}
      <div className="flex-1" />
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="h-7 px-3 text-[11px] font-medium border-[#DCDBD6] text-[#3E4349] hover:bg-[#F8F8F7] shrink-0"
        onClick={onManage}
      >
        Manage Images
        <ChevronRight className="w-3 h-3 ml-1" />
      </Button>
    </div>
  );
}

export default function DocumentWorkflowPanel({
  projectId,
  versionId,
  projectName,
  versionName,
  engineeringFingerprint,
  workflowStatus,
  onRetryVerification = null,
  disabled = false,
  onOpenReport,
  priceData = null,
}) {
  const navigate = useNavigate();
  // The one creation decision: installed 5.1+ system AND complete, current
  // engineering evidence (the same authority the report page validates with).
  const creation = useDocumentCreationReadiness({ projectId, versionId, priceData });
  const { technicalReport, speakerDesign, clientProposal, proposalAvailable, loading, verificationError } = workflowStatus;
  // Quiet automatic recovery first; the one working "Update results" action only
  // when it could not finish. The retry prop is kept for callers but no longer
  // the dealer's action: re-reading alone cannot repair an out-of-date result.
  const { notice, onUpdateResults } = useResultsRecovery({ projectId, versionId, workflowStatus, canWrite: !disabled });
  const selection = useMissingSelectionRecovery(projectId, versionId, creation.missingBassSelection,
    !disabled && !loading && !verificationError && !workflowStatus.currentIssueFingerprint
      && creation.status === 'blocked', creation.publicationStatus);
  const recovering = notice.kind === RESULTS_NOTICE.UPDATING || notice.kind === RESULTS_NOTICE.CHECKING;
  const needsUpdate = notice.kind === RESULTS_NOTICE.NEEDS_UPDATE;
  const [pickedPhotos, pickPhotos] = React.useState(null);
  const photoIds = pickedPhotos?.projectId === projectId && pickedPhotos?.versionId === versionId ? pickedPhotos.ids : [];
  const { count: imageCount, loading: imageCountLoading } = useProjectImageCount(projectId);

  // Per-user, per-issued-document download tracking. Each issued document has
  // a unique record id; the store persists across navigation, refresh and
  // reopening. A replacement document gets a new record id, so it starts as
  // "not downloaded" until the user downloads that specific document.
  const { user } = useAuth();
  const userId = user?.id || null;
  const trDownload = useDocumentDownloadStatus(userId, technicalReport.record?.id);
  const sdDownload = useDocumentDownloadStatus(userId, speakerDesign.record?.id);
  const cpDownload = useDocumentDownloadStatus(userId, clientProposal.record?.id);
  const [downloadingKeys, setDownloadingKeys] = React.useState({});
  // Local mirror of the persisted download status, keyed by record id. Set
  // synchronously the instant a retrieval succeeds, so the button turns green
  // immediately even before the external-store re-render settles. Keyed by
  // record id (not doc key) so a replacement document with a new id starts as
  // "not downloaded" — the persisted store handles cross-session survival.
  const [localDownloadedIds, setLocalDownloadedIds] = React.useState({});

  // Retrieves the existing stored PDF only — never regenerates, captures or
  // uploads. The store is marked only after the retrieval succeeds, so a
  // failed download never turns the button green.
  const handleDownload = async (docKey, record, markDownloaded) => {
    if (!record) return;
    setDownloadingKeys((prev) => ({ ...prev, [docKey]: true }));
    try {
      await downloadIssuedDocument(record);
      markDownloaded();
      if (record.id) {
        setLocalDownloadedIds((prev) => ({ ...prev, [record.id]: true }));
      }
    } catch (error) {
      console.error(`[DocumentWorkflowPanel] Download failed for ${docKey}:`, error);
      alert(error?.message || 'This document could not be downloaded.');
    } finally {
      setDownloadingKeys((prev) => {
        const next = { ...prev };
        delete next[docKey];
        return next;
      });
    }
  };

  const resolveDownloadState = (docKey, record, storeDownloaded) => {
    if (downloadingKeys[docKey]) return 'downloading';
    if (!record?.id) return 'idle';
    if (localDownloadedIds[record.id] || storeDownloaded) return 'downloaded';
    return 'idle';
  };

  const trDownloadState = resolveDownloadState('tr', technicalReport.record, trDownload.downloaded);
  const sdDownloadState = resolveDownloadState('sd', speakerDesign.record, sdDownload.downloaded);
  const cpDownloadState = resolveDownloadState('cp', clientProposal.record, cpDownload.downloaded);

  const onTrDownload = technicalReport.record ? () => handleDownload('tr', technicalReport.record, trDownload.markDownloaded) : null;
  const onSdDownload = speakerDesign.record ? () => handleDownload('sd', speakerDesign.record, sdDownload.markDownloaded) : null;
  const onCpDownload = clientProposal.record ? () => handleDownload('cp', clientProposal.record, cpDownload.markDownloaded) : null;

  const openStoredPdf = async (record) => {
    if (!record) return;
    try {
      await openIssuedDocument(record);
    } catch (error) {
      console.error('[DocumentWorkflowPanel] Open stored PDF failed:', error);
      alert(error?.message || 'This document could not be opened.');
    }
  };

  // Project context is maintained in the Projects section. Report creation reads
  // what is already saved for this version and never asks design questions.
  const contextBusyRef = React.useRef(false);
  // Only warm the static renderer when the reporting area is available.
  // No project data, report generation or storage runs ahead of confirmation.
  React.useEffect(() => {
    if (disabled || !creation.canCreate || !window.requestIdleCallback || navigator.connection?.saveData) return;
    const handle = window.requestIdleCallback(() => {
      import('../library/preparedReportRaster.js').catch(() => {});
    });
    return () => window.cancelIdleCallback(handle);
  }, [disabled, creation.canCreate]);

  const navigateToReportRenderer = (options = {}) => {
    if (disabled || !projectId || !versionId) return;
    // The shared builder also carries the temporary skip exclusions from this
    // panel's review, so the report page does not re-ask skipped questions.
    navigate(buildReportRendererUrl({
      projectId,
      versionId,
      shared: isSharedProject(projectId),
      ...options,
    }), photoIds.length ? {state:{reportPhotos:pickedPhotos}} : undefined);
  };

  const handleTechnicalReportAct = async () => {
    if (!creation.canCreate) return;
    if (contextBusyRef.current) return;
    contextBusyRef.current = true;
    let proceed;
    try {
      proceed = await resolveSavedDesignContext({ projectId, versionId });
    } catch (error) {
      alert(error?.message || 'The saved project context could not be read. Please try again.');
      return;
    } finally {
      contextBusyRef.current = false;
    }
    navigateToReportRenderer({
      // Create / Create New / Retry are explicit generation requests, even
      // when deleting the issued PDF left an older ReportSnapshot behind.
      // Read current published evidence through the existing update flow.
      // Opening an issued PDF remains the separate openStoredPdf action.
      updateReport: true,
      autoStore: true,
      regenerateIntent: true,
      skipQuestionIds: proceed.skippedQuestionIds,
      contextRevision: proceed.contextRevision,
    });
  };

  const handleSpeakerDesignAct = (regenerate = false) => {
    if (disabled || !creation.canCreate || !projectId || !versionId) return;
    void ensureSpeakerDesignForVersion({
      regenerate: regenerate === true,
      projectId,
      versionId,
      engineeringFingerprint: workflowStatus.currentIssueFingerprint || engineeringFingerprint || null,
    });
  };

  const handleClientProposalAct = () => {
    if (!projectId) return;
    const shared = isSharedProject(projectId);
    const destination = createProposalPath({ projectId, versionId, shared });
    if (shared) navigate(destination);
    else window.location.assign(destination);
  };

  const openImageLibrary = () => {
    if (!projectId) return;
    navigate(imageLibraryPath(projectId, versionId));
  };

  const trState = technicalReport.state;
  const sdState = speakerDesign.state;
  const cpState = clientProposal?.state || WORKFLOW_STATE.NOT_CREATED;

  const preparation = useDocumentPreparation({
    projectId, versionId, disabled, workflowStatus, creation,
    report: handleTechnicalReportAct, speakers: handleSpeakerDesignAct,
  });
  const prepareReport = preparation.canPrepare && trState === WORKFLOW_STATE.OUTDATED;
  const prepareSpeakers = preparation.canPrepare && sdState === WORKFLOW_STATE.OUTDATED;
  const updating = preparation.pending;
  const hasPrevious = [trState,sdState,cpState].includes(WORKFLOW_STATE.OUTDATED);
  const missingPrerequisites = [];
  if (trState !== WORKFLOW_STATE.READY) missingPrerequisites.push('Technical Report');
  if (sdState !== WORKFLOW_STATE.READY) missingPrerequisites.push('Speaker Design');

  // Verification unavailable: the stored document exists but its source could
  // not be compared to the current design (a frozen publication is missing).
  // It is distinct from Outdated (a material change was established) and offers
  // a Retry that re-runs verification WITHOUT regenerating the document.
  const VERIFICATION_UNAVAILABLE_COPY = verificationError ? notice.message : 'We couldn’t check this file against the current design.';
  const trDisplayReason = trState === WORKFLOW_STATE.OUTDATED
    ? technicalReport.freshnessReason
    : trState === WORKFLOW_STATE.VERIFICATION_UNAVAILABLE
      ? VERIFICATION_UNAVAILABLE_COPY
      : technicalReport.reason;
  const sdDisplayReason = sdState === WORKFLOW_STATE.OUTDATED
    ? speakerDesign.freshnessReason
    : sdState === WORKFLOW_STATE.VERIFICATION_UNAVAILABLE
      ? VERIFICATION_UNAVAILABLE_COPY
      : speakerDesign.reason;

  // A document that has not been created carries no status badge: the creation
  // button itself shows whether creation is possible. Badges remain for issued,
  // generating, outdated, failed or unverified documents.
  const badgeLabel = (stepKey, state) =>
    state === WORKFLOW_STATE.NOT_CREATED ? null : resolveStepDisplayLabel(stepKey, state, proposalAvailable);
  const trLabel = badgeLabel(WORKFLOW_STEP.TECHNICAL_REPORT, trState);
  const sdLabel = badgeLabel(WORKFLOW_STEP.SPEAKER_DESIGN, sdState);
  const cpLabel = badgeLabel(WORKFLOW_STEP.CLIENT_PROPOSAL, cpState);

  const trIsVerificationUnavailable = trState === WORKFLOW_STATE.VERIFICATION_UNAVAILABLE;
  const sdIsVerificationUnavailable = sdState === WORKFLOW_STATE.VERIFICATION_UNAVAILABLE;
  const cpIsVerificationUnavailable = cpState === WORKFLOW_STATE.VERIFICATION_UNAVAILABLE;

  const canIssueFresh = !disabled && !!workflowStatus.currentIssueFingerprint;
  const freshReport = trIsVerificationUnavailable && technicalReport.record && canIssueFresh;
  const freshSchedule = sdIsVerificationUnavailable && speakerDesign.record && canIssueFresh;
  // canAct = the action button is shown. actDisabled = it is shown greyed out
  // because the operation cannot proceed yet. Retry-verification never creates a
  // document, so it is not held back by system completeness.
  const isCreatable = (state) =>
    state === WORKFLOW_STATE.NOT_CREATED || state === WORKFLOW_STATE.PREVIOUS || state === WORKFLOW_STATE.OUTDATED || state === WORKFLOW_STATE.FAILED;
  const combinedCheck = trIsVerificationUnavailable && sdIsVerificationUnavailable && cpIsVerificationUnavailable;
  const trCanAct = trIsVerificationUnavailable ? (needsUpdate || !verificationError) : isCreatable(trState);
  const sdCanAct = sdIsVerificationUnavailable ? (needsUpdate || !verificationError) : isCreatable(sdState);
  const cpCanAct = cpIsVerificationUnavailable ? (needsUpdate || !verificationError) :
    isCreatable(cpState) && (cpState !== WORKFLOW_STATE.PREVIOUS || proposalAvailable);
  const trActDisabled = disabled || (!trIsVerificationUnavailable && !creation.canCreate && !prepareReport);
  const sdActDisabled = disabled || (!sdIsVerificationUnavailable && !creation.canCreate && !prepareSpeakers);
  const cpActDisabled = disabled || (!cpIsVerificationUnavailable && !proposalAvailable);
  const creationHint = preparation.unavailable || creation.message;

  const trActLabel = trIsVerificationUnavailable
    ? (notice.action || "Check again")
    : trState === WORKFLOW_STATE.OUTDATED ? 'Update Technical Report' : trState === WORKFLOW_STATE.FAILED ? 'Retry Technical Report' : 'Create Technical Report';
  const sdActLabel = sdIsVerificationUnavailable
    ? (notice.action || "Check again")
    : sdState === WORKFLOW_STATE.OUTDATED ? 'Update Speaker Design' : sdState === WORKFLOW_STATE.FAILED ? 'Retry Speaker Design' : 'Create Speaker Design';
  const cpActLabel = cpIsVerificationUnavailable
    ? (notice.action || "Check again")
    : cpState === WORKFLOW_STATE.OUTDATED ? 'Update Client Proposal' : cpState === WORKFLOW_STATE.FAILED ? 'Retry Client Proposal' : 'Create Client Proposal';

  const trOnAct = trIsVerificationUnavailable ? onUpdateResults : prepareReport
    ? () => preparation.start('report') : handleTechnicalReportAct;
  const sdOnAct = sdIsVerificationUnavailable ? onUpdateResults : prepareSpeakers
    ? () => preparation.start('speakers') : handleSpeakerDesignAct;
  const cpOnAct = cpIsVerificationUnavailable ? onUpdateResults : handleClientProposalAct;

  const cpIsCreated = cpState === WORKFLOW_STATE.READY;
  const cpDisplayReason = cpIsVerificationUnavailable
    ? VERIFICATION_UNAVAILABLE_COPY
    : cpState === WORKFLOW_STATE.OUTDATED
      ? (clientProposal?.freshnessReason || null)
      : null;
  // The existing proposal prerequisite, stated once the system itself is ready
  // (before then the single design hint above already explains what is needed).
  const cpHint = cpCanAct && !cpIsVerificationUnavailable && !proposalAvailable && missingPrerequisites.length > 0
    ? `Available once the ${missingPrerequisites.join(' and ')} ${missingPrerequisites.length === 1 ? 'is' : 'are'} up to date.`
    : null;

  return (
    <div className="space-y-2.5" data-document-workflow="">
      {combinedCheck && !loading && !updating && <div role="status" className="text-sm text-[#555650] py-1">
        {VERIFICATION_UNAVAILABLE_COPY}
        {(needsUpdate || !verificationError) && <button className="ml-4 font-semibold text-[#213428] underline underline-offset-4"
          type="button" disabled={disabled && workflowStatus.designChanged} onClick={onUpdateResults}>{notice.action || "Check again"}</button>}
      </div>}
      {updating ? (
        <div className="flex items-center gap-3 px-3 py-2 rounded-lg bg-[#EDF2EF] text-sm text-[#213428]">
          <span className="animate-spin w-4 h-4 border-2 border-current border-r-transparent rounded-full" aria-hidden="true"/>
          <span role="status" className="flex-1">{preparation.message}</span>
          <button type="button" onClick={preparation.cancel} className="px-2 min-h-11 font-semibold">Cancel</button>
        </div>
      ) : !loading && !verificationError && !combinedCheck && (
        <div role="status" className="text-sm text-[#213428] leading-snug py-1">
          {preparation.message || selection?.message || (prepareReport || prepareSpeakers
            ? 'Your design has changed. We’ll check the latest results as part of the update.'
            : !creation.canCreate ? creationHint
            : hasPrevious ? 'Your design has changed. Update the documents you need.' : null)}
          {selection?.retry && <button type="button" className="ml-4 font-semibold underline underline-offset-4"
            onClick={selection.retry}>{RESULTS_MESSAGE.UPDATE_ACTION}</button>}
        </div>
      )}
      {user?.role === 'admin' && <p className="text-xs text-[#625143]">
        Typical English API cost per single design · Technical Report 26p · Client Proposal 26p · 50p limit each. Opening a saved PDF is free.
      </p>}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <DocumentCard
          verifying={loading || (trIsVerificationUnavailable && recovering)}
          groupNotice={combinedCheck || updating} verifyingLabel={notice.message}
          number="1a"
          label="Technical Report"
          icon={FileText}
          state={trState}
          stateLabel={combinedCheck ? null : trLabel}
          reason={combinedCheck ? null : trDisplayReason}
          canAct={!updating && !combinedCheck && trCanAct}
          actDisabled={trActDisabled}
          actLabel={trActLabel}
          onAct={trOnAct}
          onOpen={technicalReport.record ? () => openStoredPdf(technicalReport.record) : null}
          openLabel={trState === WORKFLOW_STATE.OUTDATED ? 'Open previous PDF' : 'Open'}
          onSecondary={(trState === WORKFLOW_STATE.READY || freshReport) && canIssueFresh && creation.canCreate && !updating ? handleTechnicalReportAct : null}
          secondaryLabel="Create New"
          onDownload={onTrDownload}
          downloadState={trDownloadState}
          primary
        />
        <DocumentCard
          verifying={loading || (sdIsVerificationUnavailable && recovering)}
          groupNotice={combinedCheck || updating} verifyingLabel={notice.message}
          number="1b"
          label="Speaker Design"
          icon={Speaker}
          state={sdState}
          stateLabel={combinedCheck ? null : sdLabel}
          reason={combinedCheck ? null : sdDisplayReason}
          canAct={!updating && !combinedCheck && sdCanAct}
          actDisabled={sdActDisabled}
          actLabel={sdActLabel}
          onAct={sdOnAct}
          onOpen={speakerDesign.record ? () => openStoredPdf(speakerDesign.record) : null}
          openLabel={sdState === WORKFLOW_STATE.OUTDATED ? 'Open previous PDF' : 'Open'}
          onSecondary={(sdState === WORKFLOW_STATE.READY || freshSchedule) && creation.canCreate && canIssueFresh && !updating
            ? () => handleSpeakerDesignAct(true) : null}
          secondaryLabel="Create New"
          onDownload={onSdDownload}
          downloadState={sdDownloadState}
        />
      </div>

      <DocumentCard
        verifying={loading || (cpIsVerificationUnavailable && recovering)}
        groupNotice={combinedCheck || updating} verifyingLabel={notice.message}
        number="2"
        label="Client Proposal"
        icon={Presentation}
        state={cpState}
        stateLabel={combinedCheck ? null : cpLabel}
        reason={combinedCheck ? null : cpDisplayReason}
        canAct={!updating && !combinedCheck && cpCanAct}
        actDisabled={cpActDisabled}
        hint={cpHint}
        actLabel={cpActLabel}
        onAct={cpOnAct}
        onOpen={clientProposal.record ? () => openStoredPdf(clientProposal.record) : null}
        openLabel={cpState === WORKFLOW_STATE.OUTDATED ? 'Open previous PDF' : 'Open'}
        primary={proposalAvailable && !cpIsCreated}
        onSecondary={!updating && cpIsCreated ? handleClientProposalAct : null}
        secondaryLabel={cpIsCreated ? 'Create New' : null}
        onDownload={onCpDownload}
        downloadState={cpDownloadState}
        />

      {imageCount > 0 && !disabled && canIssueFresh && <ReportPhotoPicker key={projectId+':'+versionId}
        projectId={projectId} versionId={versionId} ids={photoIds}
        onPick={ids => pickPhotos({projectId,versionId,ids})} />}
      <UploadedImagesRow
        count={imageCount}
        loading={imageCountLoading}
        onManage={openImageLibrary}
      />
    </div>
  );
}
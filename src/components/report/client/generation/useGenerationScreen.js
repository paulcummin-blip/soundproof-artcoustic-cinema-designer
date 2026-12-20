/**
 * useGenerationScreen
 * -------------------
 * REPORT-05A. Joins the lifecycle signals the Technical Report generation page
 * ALREADY holds into the props of the generation screen, and hands the verified
 * completion to the report route.
 *
 * It subscribes to the export's own in-memory progress store (no request), keeps
 * the elapsed clock, and decides whether the screen is shown. It starts nothing,
 * retries nothing and writes nothing: every action it passes on is an existing
 * handler of the page.
 *
 * The screen is NOT shown for a failure the page already presents with its own
 * diagnostics and Retry (the saved-engineering read failure, the ADI commentary
 * failure), nor for the not-ready and no-pages states: those never mount the
 * unfinished report, and their existing panels remain the way to recover.
 */

import { useEffect, useMemo, useSyncExternalStore } from 'react';
import useGenerationClock from './useGenerationClock';
import {
  GENERATION_MODE,
  buildVersionLabel,
  resolveGenerationExperience,
} from './technicalReportGeneration';

export default function useGenerationScreen({
  projectId,
  publication,
  progressStore,
  reportReady,
  reportFullyReady,
  adiRunning,
  illustrationReady,
  illustrationFailure = null,
  snapshotSaving = false,
  snapshotAttention = null,
  waitingDetail = null,
  notReady = false,
  noPages = false,
  externalFailureShown = false,
  projectName = null,
  versionNumber = null,
  versionName = null,
  retryMissing,
  onBack,
  onStored,
}) {
  const progress = useSyncExternalStore(progressStore.subscribe, progressStore.getSnapshot, progressStore.getSnapshot);

  // One pre-export action at a time: the illustration retry, otherwise the report record retry.
  const attention = (!externalFailureShown && publication.status === 'idle')
    ? (illustrationFailure || snapshotAttention)
    : null;

  const experience = resolveGenerationExperience({
    publicationStatus: publication.status,
    progress,
    failures: publication.failed,
    reportReady,
    reportFullyReady,
    adiRunning,
    illustrationReady,
    snapshotSaving,
    integrityPending: !!waitingDetail,
    attention,
  });

  const running = experience.mode !== GENERATION_MODE.FAILED && experience.mode !== GENERATION_MODE.READY;
  const clock = useGenerationClock({ running, stageKey: experience.stageKey });
  // REPORT-06: the display reads the clock on demand. Handing the values over as
  // props would make every second a re-render of this page and the whole report
  // beneath it; the generation screen ticks itself instead, outside the report.
  const elapsedClock = useMemo(() => ({
    running: clock.running,
    getElapsedSeconds: clock.getElapsedSeconds,
    getStageSeconds: clock.getStageSeconds,
  }), [clock.running, clock.getElapsedSeconds, clock.getStageSeconds]);
  const versionLabel = buildVersionLabel(versionNumber, versionName);

  const completion = () => ({ elapsedSeconds: clock.getElapsedSeconds(), projectName, versionLabel });

  // The route takes over only when the authoritative publication status says the document is
  // stored, verified and registered. The clock's own effect has already frozen the elapsed time.
  // The Technical Report is handed over the moment it is verified and registered.
  // A companion Speaker Design that still has to be recovered never holds the
  // report back: its own recovery is offered where the document is named.
  const reportStored = publication.reportStored === true;
  useEffect(() => {
    if (publication.status === 'complete' || publication.reportStored === true) onStored(completion());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [publication.status, publication.reportStored, onStored]);

  if (!projectId || notReady || noPages || externalFailureShown || reportStored) return null;

  return {
    mode: experience.mode,
    steps: experience.steps,
    secondary: experience.secondary,
    notice: experience.notice,
    clock: elapsedClock,
    projectName,
    versionLabel,
    waitingDetail: experience.mode === GENERATION_MODE.WORKING ? waitingDetail : null,
    onRetryItem: retryMissing,
    onRetryGeneric: experience.mode === GENERATION_MODE.ATTENTION
      ? attention?.onRetry || null
      : () => retryMissing('project_report'),
    onBack,
    onView: experience.mode === GENERATION_MODE.READY ? () => onStored(completion()) : null,
  };
}
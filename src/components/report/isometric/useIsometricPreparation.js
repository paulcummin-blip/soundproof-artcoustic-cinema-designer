// useIsometricPreparation.js
// ---------------------------------------------------------------------------
// The report page's view of the 3D illustration preparation.
//
//   - Reads the shared readiness store (ready / preparing / failed + failure kind).
//   - Bounds the wait: a preparation that has not resolved within the timeout
//     becomes a terminal failure, so the report never waits indefinitely.
//   - Reports one terminal failure, once, to System Health as report illustration
//     preparation. A temporary failure that recovers is never reported.
//   - Offers the single Retry image action, available as soon as the preparation
//     fails, whether or not the rest of the report has reached its ready state.

import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';

import { reportClientFailure } from '@/components/systemHealth/clientExperienceMonitor';
import { reportIllustrationFailure } from '@/components/systemHealth/reportIllustrationFailure';
import {
  expireStalledIsometricPreparation,
  isometricAttemptCount,
  isometricFailureSeq,
  isometricPreparationId,
  isometricPreparationRemainingMs,
  isometricReportError,
  isometricReportFailureKind,
  isometricReportStatus,
  requestIsometricRetry,
  startIsometricPreparation,
  subscribeIsometricReportReady,
} from './isometricReportReadinessStore';
import { illustrationFailureMessage } from './isometricPreparation';

/**
 * @param {object} p
 * @param {string|null} p.readinessKey  "projectId::versionId"
 * @param {boolean} p.active  true once the image preparation may begin
 * @param {string|null} p.projectId
 * @param {string|null} p.versionId
 */
export default function useIsometricPreparation({ readinessKey, active, projectId, versionId }) {
  const subscribe = subscribeIsometricReportReady;
  const status = useSyncExternalStore(subscribe, () => isometricReportStatus(readinessKey), () => 'pending');
  const kind = useSyncExternalStore(subscribe, () => isometricReportFailureKind(readinessKey), () => null);
  const failureSeq = useSyncExternalStore(subscribe, () => isometricFailureSeq(readinessKey), () => 0);

  const preparing = status === 'pending' || status === 'recovering';
  const failed = status === 'failed';

  // Bound the wait: begin the clock once preparation may start, then expire it.
  useEffect(() => {
    if (!readinessKey || !active || !preparing) return undefined;
    startIsometricPreparation(readinessKey);
    const remaining = isometricPreparationRemainingMs(readinessKey);
    if (remaining === null) return undefined;
    const timer = setTimeout(() => expireStalledIsometricPreparation(readinessKey), remaining + 25);
    return () => clearTimeout(timer);
  }, [readinessKey, active, preparing, failureSeq, status]);

  // One System Health occurrence per terminal failure.
  const lastReported = useRef(null);
  useEffect(() => {
    if (!failed || !readinessKey || lastReported.current === `${readinessKey}:${failureSeq}`) return;
    lastReported.current = `${readinessKey}:${failureSeq}`;
    reportIllustrationFailure({
      projectId,
      versionId,
      preparationId: isometricPreparationId(readinessKey),
      failureSeq,
      kind,
      attempts: isometricAttemptCount(readinessKey),
      message: isometricReportError(readinessKey),
    }, reportClientFailure);
  }, [failed, failureSeq, readinessKey, projectId, versionId, kind]);

  const retry = useCallback(() => requestIsometricRetry(readinessKey), [readinessKey]);

  return {
    status,
    preparing,
    failed,
    kind,
    message: failed ? illustrationFailureMessage(kind) : null,
    retry,
  };
}
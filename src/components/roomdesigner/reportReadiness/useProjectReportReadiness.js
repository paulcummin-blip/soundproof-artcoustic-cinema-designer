/**
 * useProjectReportReadiness
 * -------------------------
 * The Project Report verdict for the project (Room Designer) page.
 *
 * It reads the SAME authorities the Project Report page reads, and derives
 * nothing of its own:
 *   - useVersionedEngineeringAuthority — the version's durable engineering
 *     publication and its one publication verdict.
 *   - useReportSnapshot — the saved Project Report and its own saved-vs-design
 *     source fingerprints (the report's single staleness authority).
 *   - reportReadinessAuthority.deriveReportReadiness — the required-data and
 *     assessment checklist.
 *
 * Read-only: no analysis is mounted, no report is generated, nothing is saved.
 */

import { useEffect, useMemo, useState } from 'react';
import { useAppState } from '@/components/AppStateProvider';
import { useVersionedEngineeringAuthority } from '@/components/engineering/useVersionedEngineeringAuthority';
import { statesBassAuthority } from '@/components/engineering/versionedEngineeringAuthority';
import { readBassPendingIndicator } from '@/components/state/designReviewHandoff';
import { deriveReportReadiness, buildPricingMissingItem } from '@/components/report/reportReadinessAuthority';
import { useReportSnapshot } from '@/components/report/useReportSnapshot';
import {
  REPORT_SNAPSHOT_TYPE,
  currentSourceFingerprints,
} from '@/components/report/reportSnapshotAuthority';
import { composeProjectReportVerdict } from './projectReportReadiness';
import { resolveProjectReportIssues } from './projectReportIssues';

import { sameOccupiedGeometry } from '@/components/engineering/savedGeometryAuthority';
import { missingSelection } from '@/components/documentWorkflow/useMissingSelectionRecovery';

export function useProjectReportReadiness({
  projectId = null,
  versionId = null,
  hydrating = false,
  // The Room Designer's live priced schedule (the same object its sidebar
  // reads). The verdict reads the CURRENT Product Master from it so the button
  // never claims commercial readiness from unknown pricing and agrees with the
  // report's pricing decision. Null/undefined = pricing not available yet.
  priceData = null,
} = {}) {
  const appState = useAppState();

  // A running bass assessment changes the verdict, so the button keeps reading
  // the existing bass-pending indicator while it is on screen.
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const interval = setInterval(() => setTick((value) => value + 1), 1000);
    return () => clearInterval(interval);
  }, []);

  const authority = useVersionedEngineeringAuthority(projectId, versionId, {
    finalReport: true,
  });

  const geometryVerified = appState?.activeVersionId === versionId && appState?.isProjectHydrationReady === true
    && sameOccupiedGeometry(appState.seatingPositions, authority.publication?.report_snapshot?.seatingPositions);
  const engineeringSummary = authority.snapshot?.engineeringSummary
    ?? authority.snapshot?.rating?.engineeringSummary
    ?? null;

  // The report page's own "project as it stands now" fingerprints. The saved
  // report is judged against exactly these, so both surfaces agree.
  const currentFingerprints = useMemo(
    () =>
      currentSourceFingerprints({
        authoritySnapshot: authority.snapshot,
        engineeringSummary,
      }),
    [authority.snapshot, engineeringSummary],
  );

  const report = useReportSnapshot({
    projectId,
    versionId,
    reportType: REPORT_SNAPSHOT_TYPE.PROJECT,
    currentFingerprints,
  });

  // Pricing status from the Room Designer's live priced schedule — the same
  // object the page already computes for the sidebar. Reusing it means no
  // second pricing computation and no new readiness authority: the button and
  // the report read the same CURRENT Product Master. While the Product Master
  // loads, pricing is unknown (never a transient block). A genuine missing
  // price names the product so the popover states exactly what to fix.
  const priceLoading = !!priceData?.priceMapLoading;
  const priceIncompleteCount = Number(priceData?.incompletePriceCount) || 0;
  const pricingStatus = !priceData || priceLoading
    ? 'unknown'
    : (priceIncompleteCount > 0 ? 'incomplete' : 'ok');
  const pricingMissingItem = pricingStatus === 'incomplete' ? buildPricingMissingItem(priceData) : null;

  const readiness = useMemo(
    () =>
      deriveReportReadiness({
        hydrating: hydrating || authority.loading || report.loading,
        roomDims: appState?.roomDims || null,
        placedSpeakers: appState?.speakerSystem?.placedSpeakers || [],
        engineeringSummary,
        assessment: {
          reportComplete: geometryVerified && authority.reportComplete,
          status: authority.publicationGate?.status,
          reason: authority.reportCompleteness?.reason,
        },
        bassPerformance: statesBassAuthority(engineeringSummary) ? engineeringSummary : null,
        pricingStatus,
        pricingMissingItem,
        bassCalculating: readBassPendingIndicator(projectId) === true,
      }),
    [
      hydrating,
      authority.loading,
      geometryVerified,
      authority.reportComplete,
      authority.publicationGate?.status,
      authority.reportCompleteness?.reason,
      report.loading,
      appState?.roomDims,
      appState?.speakerSystem?.placedSpeakers,
      engineeringSummary,
      projectId,
      pricingStatus,
      pricingMissingItem,
      tick,
    ],
  );

  // The short, user-facing reasons the status popover shows. Translated from the
  // authorities' verdicts — never a second readiness rule.
  const issues = useMemo(
    () =>
      resolveProjectReportIssues({
        readiness,
        reportCompleteness: authority.reportCompleteness,
      }),
    [readiness, authority.reportCompleteness],
  );

  const verdict = useMemo(
    () =>
      composeProjectReportVerdict({
        readiness,
        snapshotStatus: report.status,
        changedKeys: report.changedKeys,
        issues,
      }),
    [readiness, report.status, report.changedKeys, issues],
  );

  return {
    ...verdict,
    missingBassSelection: pricingStatus === 'ok' && appState?.activeVersionId === versionId && appState?.isProjectHydrationReady
      ? missingSelection(authority, versionId) : null,
    publicationStatus: authority.publicationAttempt?.status,
    // A successful comparison with an older PDF does not establish report readiness.
    assessment: {
      active: appState?.activeVersionId === versionId && appState?.isProjectHydrationReady === true,
      retry: authority.retry,
      fingerprint: authority.publication?.engineering_fingerprint,
      readFailed: authority.readFailed || authority.bassRestoreFailed || authority.durable?.readState === 'failed',
      changed: authority.durable?.status === 'stale' || (!!authority.publication && !geometryVerified),
      needsBass: authority.bassAuthorityOutOfDate || issues.some(i => i.key === 'bass'),
    },
    loading: authority.loading || report.loading,
    generatedAt: report.generatedAt || null,
    generatedBy: report.generatedBy || null,
  };
}

export default useProjectReportReadiness;
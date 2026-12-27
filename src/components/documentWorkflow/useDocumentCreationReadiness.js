/**
 * useDocumentCreationReadiness
 * ----------------------------
 * The one document-creation decision for the System Designer. Reads the same
 * report-readiness authorities the Project Report page reads
 * (useProjectReportReadiness) plus the installed-system check, and nothing else.
 * Updates automatically as the designer completes the system.
 *
 * Read-only: calculates nothing acoustic, saves nothing, publishes nothing.
 */

import { useMemo } from 'react';
import { useAppState } from '@/components/AppStateProvider';
import { useProjectReportReadiness } from '@/components/roomdesigner/reportReadiness/useProjectReportReadiness';
import { resolveMinimumSystem } from './minimumSystemCompleteness';
import { resolveDocumentCreation } from './documentCreationReadiness';

export function useDocumentCreationReadiness({ projectId = null, versionId = null, priceData = null } = {}) {
  const appState = useAppState();
  const readiness = useProjectReportReadiness({ projectId, versionId, priceData });

  const system = useMemo(
    () => resolveMinimumSystem({
      placedSpeakers: appState?.speakerSystem?.placedSpeakers,
      subwooferInstances: appState?.subwooferInstances,
      subwoofers: appState?.subwoofers,
      roomDims: appState?.roomDims,
      seatingPositions: appState?.seatingPositions,
    }),
    [
      appState?.speakerSystem?.placedSpeakers,
      appState?.subwooferInstances,
      appState?.subwoofers,
      appState?.roomDims,
      appState?.seatingPositions,
    ],
  );

  return useMemo(
    () => ({ ...resolveDocumentCreation({ systemComplete: system.complete, readiness }),
      missingBassSelection: readiness?.missingBassSelection, publicationStatus: readiness?.publicationStatus,
      assessment: readiness.assessment,
      assessmentBlocked: readiness.missing?.some(item => ['engineering_publication','rp22','bass'].includes(item.key)),
      issue: readiness.issues?.[0],
    }),
    [system.complete, readiness],
  );
}

export default useDocumentCreationReadiness;
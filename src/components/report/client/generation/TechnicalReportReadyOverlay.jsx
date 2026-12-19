/**
 * TechnicalReportReadyOverlay
 * ---------------------------
 * REPORT-05A. The completion state of the generation screen, shown by the report
 * route once the authoritative publication status has confirmed that the Technical
 * Report is stored, verified and registered. It carries the project, version and
 * elapsed time of the attempt that just finished, and one action that reveals the
 * stored report with its existing viewing and download controls.
 */

import React from 'react';
import TechnicalReportGenerationOverlay from './TechnicalReportGenerationOverlay';
import { GENERATION_MODE, resolveGenerationExperience } from './technicalReportGeneration';

export default function TechnicalReportReadyOverlay({ completion, onView }) {
  if (!completion) return null;
  const { steps } = resolveGenerationExperience({ publicationStatus: 'complete' });
  return (
    <TechnicalReportGenerationOverlay
      mode={GENERATION_MODE.READY}
      steps={steps}
      elapsedSeconds={completion.elapsedSeconds || 0}
      projectName={completion.projectName || null}
      versionLabel={completion.versionLabel || null}
      onView={onView}
    />
  );
}
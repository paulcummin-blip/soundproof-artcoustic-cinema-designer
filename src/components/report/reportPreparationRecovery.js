// Snapshot checks run before PDF creation. A cold report route may have
// verified frozen evidence without having mounted the Room Designer store.
export async function readReportBass({ projectId, versionId, read, hydrate }) {
  const live = read(projectId, versionId);
  if (live?.status !== 'loading' || live.currentFingerprint || live.contract) return live;
  // One read only. Never recalculate, reset a newer edit or replace a conflict.
  await hydrate(projectId, versionId);
  return read(projectId, versionId);
}

const recovery = {
  assessment: ['Design check needed', 'We couldn’t verify the assessment for this design. Return to the project and check the latest results.'],
  changed: ['The design has changed', 'Return to the project and update the Technical Report from the latest design.'],
  bass: ['Bass results need checking', 'We couldn’t confirm the saved bass results for this design. Return to the project and check the assessment.'],
  conflict: ['Bass results differ', 'The saved bass results disagree. Return to the project and review the assessment before creating the report.'],
  evidence: ['Report details incomplete', 'We couldn’t confirm all the details needed for this report. Return to the project and check the current design.'],
  access: ['Editing access required', 'Return to the project to check your editing access.'],
  read: ['We couldn’t check the saved design', 'Try the design check again. No new PDF was created.', 'Retry check'],
  write: ['We couldn’t confirm the report save', 'The PDF has not been created. You can retry the save here.', 'Retry save'],
};
export function reportSaveNotice(kind, retry) {
  const [heading, message, retryLabel] = recovery[kind] || recovery.write;
  return { heading, message, retryLabel: retryLabel || null, onRetry: retryLabel ? retry : null };
}

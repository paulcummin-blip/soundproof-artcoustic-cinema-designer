// Only show the recovery action appropriate to the step that stopped.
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

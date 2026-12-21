// Validate the actual mounted print section synchronously immediately before
// snapshotIssuedComposition. Drawing readiness alone cannot attest its data.
export function verifyTechnicalAppendix(root, issue) {
  const appendix = root?.querySelector('.project-report-technical-document');
  const block = key => appendix?.querySelector('.print-only [data-report-block="' + key + '"]');
  const summary = block('performance-summary');
  const info = summary?.dataset;
  const cabinets = block('cabinet-count');
  if (!issue.projectId || !issue.versionId || !issue.issueFingerprint ||
      info?.reportProject !== issue.projectId || info.reportVersion !== issue.versionId ||
      info.reportEngineering !== issue.issueFingerprint || !summary.textContent?.trim() ||
      (issue.requireDesignRating && !block('asdr-scorecard')?.textContent?.trim()) ||
      (issue.activeCabinets > 0 && Number(cabinets?.dataset?.activeCabinets) !== issue.activeCabinets)) {
    throw new Error('The technical pages do not match the saved assessment. Reopen the report and retry before issuing it.');
  }
}

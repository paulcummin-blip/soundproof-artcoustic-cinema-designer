/**
 * reportExportIntegrity.js
 * ------------------------
 * Pure content-based export integrity validation for the consolidated Project
 * Report PDF.
 *
 * The export button has historically been gated on page presence and render
 * readiness (isometric image, plan drawings, ADI completion). Those checks do
 * not validate the actual engineering EVIDENCE the PDF carries: a PDF can
 * reach the correct page count while its post-EQ graphs are empty,
 * its Performance Summary is absent, or its RP22 parameter fields are blank.
 *
 * This module validates the real content requirements from the same authority
 * the report renders from, so an incomplete report can never export. It never
 * fabricates missing results and never substitutes old evidence — it only
 * reports what is present and what is missing.
 *
 * Pure: no React, no fetching, no side effects.
 */

import { validateRequiredParameters } from './reportParameterCompleteness';

/**
 * Validate the export integrity of the consolidated Project Report.
 *
 * @param {object} params
 * @param {object|null} params.publication - the selected engineering publication
 * @param {object|null} params.engineeringSummary - the resolved engineering summary
 * @param {object|null} params.completedBassAuthority - the frozen bass authority
 * @param {object|null} params.p19Graph - the P19 RSP graph (built from bass authority)
 * @param {boolean} [params.showDesignRating] - whether the Design Rating should appear
 * @param {boolean} [params.isometricReportImageReady] - isometric image readiness
 * @param {number} [params.pageCount] - number of composed report pages
 * @returns {{ready: boolean, issues: string[], categories: object}}
 */
export function validateReportExportIntegrity({
  publication = null,
  engineeringSummary = null,
  completedBassAuthority = null,
  p19Graph = null,
  showDesignRating = false,
  isometricReportImageReady = false,
  pageCount = 0,
} = {}) {
  const issues = [];
  const categories = {
    publication: true,
    bassFingerprint: true,
    bassAuthority: true,
    bassGraphs: true,
    p19Graph: true,
    rp22Results: true,
    performanceSummary: true,
    designRating: true,
    isometric: true,
    pages: true,
  };

  // 1. A valid engineering publication is selected.
  if (!publication) {
    issues.push('No engineering publication selected.');
    categories.publication = false;
  }

  // 2. The bass calculation fingerprint matches the publication.
  const publicationBassFp = publication?.provenance?.bass_fingerprint || null;
  const authorityFp = completedBassAuthority?.currentFingerprint || null;
  if (publicationBassFp && authorityFp && publicationBassFp !== authorityFp) {
    issues.push('Bass calculation fingerprint does not match the selected publication.');
    categories.bassFingerprint = false;
  }
  if (publicationBassFp && !authorityFp) {
    issues.push('No restored bass authority for the selected publication.');
    categories.bassFingerprint = false;
  }

  // 3. The bass authority is current and authoritative.
  if (!completedBassAuthority?.authoritative || completedBassAuthority?.authorityStatus !== 'AUTHORITATIVE') {
    issues.push('Bass authority is not current or authoritative' + (completedBassAuthority?.error || completedBassAuthority?.verificationReason ? ': ' + (completedBassAuthority.error || completedBassAuthority.verificationReason) : '.'));
    categories.bassAuthority = false;
  }
  if (!completedBassAuthority?.contract) {
    issues.push('No completed bass contract available.');
    categories.bassAuthority = false;
  }

  // The report prints the reference and all seats after EQ, against target.
  // Raw simulation and product curves belong to the designer workspace.
  const gp = completedBassAuthority?.contract?.graphPayload;
  const seats = publication?.report_snapshot?.report_project?.seating_positions;
  const ids = Array.isArray(seats) ? seats.map(seat => seat?.id) : [];
  const saved = gp?.postEqPerSeatCurves;
  const rsp = gp?.postEqRspCurve;
  const valid = curve => Array.isArray(curve) && curve.length > 1 &&
    curve.every((p,i) => Number.isFinite(p?.frequency) && p.frequency > 0 &&
      Number.isFinite(p.spl) && (!i || p.frequency > curve[i-1].frequency));
  const complete = curve => valid(curve) && curve.length === rsp.length &&
    curve.every((p,i) => p.frequency === rsp[i].frequency);
  if (!valid(rsp) || !complete(gp.productionHouseCurveTarget) ||
      !ids.length || new Set(ids).size !== ids.length || !Array.isArray(saved) ||
      ids.some(id => !id || saved.filter(row => row?.seatId === id).length !== 1 ||
        !complete(saved.find(row => row?.seatId === id).responseData))) {
    issues.push('The report needs saved post-EQ results for the reference position and every seat, plus the target curve.');
    categories.bassGraphs = false;
  }

  // Check both rendered layers. A target alone is not a measured response.
  if (!['post-eq','house-curve'].every(kind =>
      Array.isArray(p19Graph?.series) && p19Graph.series.some(row => row?.kind === kind && valid(row.data)))) {
    issues.push('P19 RSP bass response graph is not available.');
    categories.p19Graph = false;
  }

  // 6. Required RP22 parameters have terminal published evidence. Each
  // parameter is validated at its correct assessment scope (room or seat)
  // against the canonical parameter authority — not display values. Only
  // terminal scored results or explicit legitimate terminal N/A results
  // pass; provisional, incomplete, display-only and insufficient-data N/A
  // results are rejected. P19 is validated against the completed bass
  // authority's RSP-specific result when available.
  const { missing: missingParams } = validateRequiredParameters({
    parameterAuthority: engineeringSummary?.parameterAuthority || {},
    completedBassAuthority,
  });
  if (missingParams.length > 0) {
    issues.push(`RP22 parameter results are missing or incomplete: ${missingParams.map(p => 'P' + p).join(', ')}.`);
    categories.rp22Results = false;
  }

  // 7. Performance Summary is populated.
  const reportCounts = engineeringSummary?.project?.reportCounts || null;
  if (!reportCounts || !reportCounts.roomLevelCounts || typeof reportCounts.roomLevelCounts !== 'object') {
    issues.push('Performance Summary report counts are not populated.');
    categories.performanceSummary = false;
  }

  // 8. System Design Rating appears when enabled and available.
  if (showDesignRating) {
    const rating = engineeringSummary?.project?.rating || engineeringSummary?.designRating?.room || null;
    if (!rating || rating.status === 'NOT_ASSESSED') {
      issues.push('System Design Rating is enabled but not assessed.');
      categories.designRating = false;
    }
  }

  // 9. Isometric Room View image is ready.
  if (!isometricReportImageReady) {
    issues.push('Isometric Room View image is not ready.');
    categories.isometric = false;
  }

  // 10. Pages are composed.
  if (pageCount === 0) {
    issues.push('No report pages composed.');
    categories.pages = false;
  }

  const ready = issues.length === 0;
  return { ready, issues, categories };
}

export default validateReportExportIntegrity;
// This affects the explanatory text only. The issue guard stays closed throughout the read.
export function reportIntegrityMessage(integrity, bass, readingPublication) {
  if (integrity.ready) return null;
  if (readingPublication && bass?.hydrationSettled === false && !bass.error) {
    return "Checking saved engineering…";
  }
  if (/request failed with status code|HTTP [45][0-9]{2}|editing fence|rate limit/i.test(integrity.issues[0])) {
    return "We couldn’t confirm the saved results. Try again.";
  }
  return "PDF not ready: " + integrity.issues[0];
}

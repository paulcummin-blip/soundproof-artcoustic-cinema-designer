/**
 * GUARDIAN-01A — operational summary.
 *
 * Pure aggregation over stored Guardian history. Nothing here is estimated: a
 * figure that cannot be established from the records is reported as unavailable
 * rather than as zero.
 *
 * Coverage and accuracy are kept separate. An assessment is only counted as
 * reviewed when an administrator has recorded a review event for it, and an
 * accuracy percentage is only stated with the number of reviewed assessments it
 * is based on.
 */

import { LIMITS } from './policy.js';

const WINDOWS = Object.freeze({ 1: 'Last 24 hours', 7: 'Last 7 days', 30: 'Last 30 days', 0: 'All available history' });

export function windowLabel(days) {
  return WINDOWS[days] ?? null;
}

export function validWindow(days) {
  return Object.prototype.hasOwnProperty.call(WINDOWS, days) ? days : null;
}

function withinWindow(iso, sinceMs) {
  if (sinceMs === null) return true;
  const at = Date.parse(iso || '');
  return Number.isFinite(at) && at >= sinceMs;
}

const PROVIDER_FAILURES = new Set(['provider_unavailable', 'invalid_ai_response', 'execution_timeout']);

export function summariseGuardian({
  assessments = [],
  auditEvents = [],
  days = 7,
  nowMs = Date.now(),
  truncated = false,
}) {
  const sinceMs = days === 0 ? null : nowMs - days * 86400000;

  const rows = (assessments || []).filter((r) => withinWindow(r.requested_at, sinceMs));
  const events = (auditEvents || []).filter((e) => withinWindow(e.at, sinceMs));

  const reviews = new Map();
  for (const event of events) {
    if (event.event_type !== 'review' || !event.assessment_id) continue;
    reviews.set(event.assessment_id, event);
  }

  const completed = rows.filter((r) => r.status === 'completed');
  const failed = rows.filter((r) => r.status === 'failed');
  const incomplete = rows.filter((r) => r.status === 'incomplete');
  const running = rows.filter((r) => r.status === 'running');

  const reviewedRows = completed.filter((r) => reviews.has(r.assessment_id));
  const byClass = (key) => reviewedRows.filter((r) => reviews.get(r.assessment_id)?.classification === key).length;

  const incidents = new Set(rows.map((r) => r.incident_id).filter(Boolean));
  const occurrences = new Set(rows.map((r) => r.occurrence_id).filter(Boolean));

  const lastOf = (list, field) => list
    .map((r) => r[field])
    .filter((v) => typeof v === 'string' && v)
    .sort((a, b) => Date.parse(b) - Date.parse(a))[0] || null;

  const aiRows = rows.filter((r) => r.trigger_type === 'administrator_ai_request');
  const aiCompleted = aiRows.filter((r) => r.status === 'completed');
  const aiFailed = aiRows.filter((r) => r.status === 'failed');

  const usageRows = aiRows.filter((r) => r.provider_usage);
  const providerUsage = usageRows.length
    ? {
      assessments: usageRows.length,
      prompt_tokens: usageRows.reduce((sum, r) => sum + (Number(r.provider_usage.prompt_tokens) || 0), 0),
      completion_tokens: usageRows.reduce((sum, r) => sum + (Number(r.provider_usage.completion_tokens) || 0), 0),
    }
    : null;

  const reviewedCount = reviewedRows.length;
  const correct = byClass('correct');

  return {
    window: { days, label: windowLabel(days), since: sinceMs === null ? null : new Date(sinceMs).toISOString() },
    truncated,
    totals: {
      assessmentsRequested: rows.length,
      completed: completed.length,
      failed: failed.length,
      incomplete: incomplete.length,
      inFlight: running.length,
      uniqueIncidents: incidents.size,
      uniqueOccurrences: occurrences.size,
      blockedOperations: events.filter((e) => e.event_type === 'blocked_operation').length,
      pauseEvents: events.filter((e) => e.event_type === 'pause').length,
      resumeEvents: events.filter((e) => e.event_type === 'resume').length,
    },
    findings: {
      withSpecificFinding: completed.filter((r) => r.deterministic_rule && r.deterministic_rule !== 'unknown').length,
      insufficientEvidence: completed.filter((r) => !r.deterministic_rule || r.deterministic_rule === 'unknown').length,
      awaitingReview: completed.length - reviewedCount,
    },
    ai: {
      requested: aiRows.length,
      completed: aiCompleted.length,
      failed: aiFailed.length,
      providerFailures: aiFailed.filter((r) => PROVIDER_FAILURES.has(r.failure_reason)).length,
      lastSuccessAt: lastOf(aiCompleted, 'completed_at'),
      lastFailureAt: lastOf(aiFailed, 'completed_at'),
      providerUsage,
    },
    reviews: {
      reviewed: reviewedCount,
      correct,
      partiallyCorrect: byClass('partially_correct'),
      incorrect: byClass('incorrect'),
      insufficientEvidence: byClass('insufficient_evidence'),
      unsafeRecommendation: byClass('unsafe_recommendation'),
      // Stated only with the sample it rests on. Never derived from how many
      // incidents Guardian simply produced an answer for.
      accuracyPercent: reviewedCount > 0 ? Math.round((correct / reviewedCount) * 100) : null,
      accuracyBasis: reviewedCount,
    },
    lastAssessmentAt: lastOf(rows, 'requested_at'),
    lastSuccessfulAssessmentAt: lastOf(completed, 'completed_at'),
    lastFailedAssessmentAt: lastOf([...failed, ...incomplete], 'completed_at'),
    limits: LIMITS,
  };
}
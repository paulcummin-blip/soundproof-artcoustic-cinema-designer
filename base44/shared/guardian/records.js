/**
 * GUARDIAN-01A — record construction and input validation.
 *
 * Everything stored in the Guardian history passes through here first, so the
 * shape and the bounds of every written field are fixed by code rather than by
 * whatever the caller supplied.
 */

import { FAILURE_REASONS, LIMITS, REVIEW_CLASSIFICATIONS } from './policy.js';

const IDENTIFIER = /^[a-zA-Z0-9_-]{1,64}$/;

export function validIdentifier(value) {
  return typeof value === 'string' && IDENTIFIER.test(value);
}

/** Strip control characters, collapse whitespace and bound the length. */
export function sanitiseText(value, max = LIMITS.maxFindingChars) {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned ? cleaned.slice(0, max) : null;
}

export function newAssessmentId(nowMs, random) {
  const suffix = String(random()).replace(/[^a-z0-9]/gi, '').slice(0, 10) || 'x';
  return `gdn-${nowMs.toString(36)}-${suffix}`;
}

export function newPermit(nowMs, random) {
  const suffix = String(random()).replace(/[^a-z0-9]/gi, '').slice(0, 16) || 'x';
  return `prm-${nowMs.toString(36)}-${suffix}`;
}

export function validClassification(value) {
  return REVIEW_CLASSIFICATIONS.some((c) => c.key === value) ? value : null;
}

export function validReason(value) {
  return FAILURE_REASONS.includes(value) ? value : null;
}

/** Provider usage is recorded only when it is genuinely reported. */
export function normaliseUsage(usage) {
  if (!usage || typeof usage !== 'object') return null;
  const pick = (v) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : null);
  const prompt = pick(usage.prompt_tokens ?? usage.input_tokens);
  const completion = pick(usage.completion_tokens ?? usage.output_tokens);
  if (prompt === null && completion === null) return null;
  return { prompt_tokens: prompt, completion_tokens: completion };
}

/** Provider text is inert data: bounded, whitespace-normalised, never executed
 *  and never interpreted as a permission or an instruction. */
export function normaliseOpinion(text) {
  const clean = sanitiseText(text, LIMITS.maxAiTextChars);
  if (!clean) return null;
  if (/^(?:error|exception|stack trace)\b/i.test(clean)) return null;
  return clean;
}

export function attemptNumberFor(rows, occurrenceId) {
  const prior = (rows || []).filter((r) => r.occurrence_id === occurrenceId).length;
  return prior + 1;
}

export function latestFor(rows, occurrenceId) {
  const matches = (rows || [])
    .filter((r) => r.occurrence_id === occurrenceId)
    .sort((a, b) => Date.parse(b.requested_at || 0) - Date.parse(a.requested_at || 0));
  return matches[0] || null;
}
/**
 * evaluationRound.js (shared)
 * --------------------------
 * ADI-WRITER-02A. ONE COMPARISON ROUND, and everything that keeps it honest.
 *
 * A round is created BEFORE anything is generated. At that moment three things are
 * fixed for its whole life:
 *
 *   - WHICH CANDIDATES TAKE PART, and therefore which six versions exist;
 *   - THE VERSION NUMBER EACH CANDIDATE WILL WEAR, randomised from the round's own
 *     identifier, so the order can never be chosen after seeing the drafts;
 *   - THE BASIS OF EACH EDITORIAL PASS (E reviews D's draft, F reviews C's), stated
 *     in the catalogue before a single word exists.
 *
 * A round is then filled one candidate at a time. Each candidate has its own state,
 * so a failure costs one version and never the round, a retry regenerates only that
 * one, and a second click on a candidate that is already running or complete cannot
 * buy a second chargeable call.
 *
 * The candidate identity lives inside the stored result. The reviewer is given the
 * blinded view only; the key is returned by the reveal, and by nothing else.
 *
 * Pure: no React, no SDK, no runtime-specific APIs.
 */

import { evaluationCandidate, evaluationExecutionOrder, EDITORIAL_BASES } from './writerEvaluationCatalogue.js';
import { versionOrder } from './blindAcceptance.js';

/** How long an internal evaluation round is kept before it may be pruned. */
export const ROUND_RETENTION_DAYS = 90;

/** A candidate that has been running for longer than this may be retried. */
export const STALE_RUNNING_MS = 8 * 60 * 1000;

/** The states one candidate's result can be in. */
export const CANDIDATE_STATE = Object.freeze({
  PENDING: 'pending',
  RUNNING: 'running',
  COMPLETE: 'complete',
  FAILED: 'failed',
});

/** The states a round can be in. */
export const ROUND_STATE = Object.freeze({
  DRAFT: 'draft',
  RUNNING: 'running',
  COMPLETE: 'complete',
  REVIEWED: 'reviewed',
  REVEALED: 'revealed',
});

/**
 * Create a round: the order, the version numbers and the editorial bases, fixed
 * before any generation.
 *
 * @param {Object} input
 * @param {string} input.roundId — the round's identifier (also the order's seed)
 * @param {Object} input.fixture — the comparison fixture
 * @param {Array<string>} input.candidateIds — the candidates taking part
 * @param {string} [input.userId]
 * @param {string} [input.userName]
 * @param {string} [input.now]
 * @returns {Object} the round record
 */
export function newRound({ roundId, fixture, candidateIds = [], userId = null, userName = null, now = null } = {}) {
  const participants = candidateIds.filter((id) => evaluationCandidate(id));
  const order = versionOrder({ candidateIds: participants, roundId });
  const results = {};
  for (const entry of order) {
    results[entry.code] = {
      state: CANDIDATE_STATE.PENDING,
      candidate_id: entry.candidate_id,
      editorial_basis: EDITORIAL_BASES[entry.candidate_id] ?? null,
      started_at: null,
      completed_at: null,
      unavailable_reason: null,
      sections: null,
    };
  }
  return {
    round_id: roundId,
    fixture_id: fixture?.id ?? null,
    fixture_label: fixture?.label ?? null,
    // Frozen with the round, so a reopened round shows exactly what was compared.
    fixture_summary: fixture?.summary ?? null,
    status: ROUND_STATE.DRAFT,
    order,
    // The execution order is derived, never stored: drafts first, editorial after.
    execution_order: evaluationExecutionOrder(participants),
    editorial_bases: { ...EDITORIAL_BASES },
    results,
    scoring: [],
    preferred_code: null,
    revealed: false,
    revealed_at: null,
    created_by_user_id: userId,
    created_by_name: userName,
    started_at: now,
    completed_at: null,
    chargeable_calls: 0,
  };
}

/** Every version, with what it is doing, in its fixed order. */
export function roundProgress(round) {
  const order = Array.isArray(round?.order) ? round.order : [];
  const results = round?.results || {};
  const counts = { total: order.length, complete: 0, failed: 0, running: 0, pending: 0 };
  for (const entry of order) {
    const state = results?.[entry.code]?.state || CANDIDATE_STATE.PENDING;
    if (state === CANDIDATE_STATE.COMPLETE) counts.complete += 1;
    else if (state === CANDIDATE_STATE.FAILED) counts.failed += 1;
    else if (state === CANDIDATE_STATE.RUNNING) counts.running += 1;
    else counts.pending += 1;
  }
  return counts;
}

/**
 * The code that should be generated next, in dependency-safe execution order.
 *
 * Only a version that has never been attempted is offered here. A failed version is
 * never retried automatically — a retry is a chargeable request, so it is the
 * reviewer's explicit decision and never a loop's.
 *
 * An editorial version is only offered once the original it reviews exists.
 */
export function nextCandidateCode(round) {
  const execution = Array.isArray(round?.execution_order) ? round.execution_order : [];
  const results = round?.results || {};
  for (const candidateId of execution) {
    const entry = (round?.order || []).find((row) => row.candidate_id === candidateId);
    if (!entry) continue;
    const state = results?.[entry.code]?.state || CANDIDATE_STATE.PENDING;
    if (state !== CANDIDATE_STATE.PENDING) continue;
    const basis = EDITORIAL_BASES[candidateId];
    if (basis) {
      const basisEntry = (round?.order || []).find((row) => row.candidate_id === basis);
      const basisState = basisEntry ? results?.[basisEntry.code]?.state : null;
      if (basisState !== CANDIDATE_STATE.COMPLETE) continue;
    }
    return entry.code;
  }
  return null;
}

/** One version's stored result, by code. */
export function resultFor(round, code) {
  return round?.results?.[code] || null;
}

/** The code that carries one candidate. */
export function codeForCandidate(round, candidateId) {
  const entry = (round?.order || []).find((row) => row.candidate_id === candidateId);
  return entry?.code ?? null;
}

/**
 * Whether this candidate may be generated now.
 *
 * A completed version is never regenerated. A version that is still running may not
 * be started again until it has been running longer than the stale window, so a
 * double click or a duplicate request cannot buy a second chargeable call.
 */
export function canRunCandidate(round, code, { retry = false, now = Date.now() } = {}) {
  const result = resultFor(round, code);
  if (!result) return { allowed: false, reason: 'unknown_version' };
  if (result.state === CANDIDATE_STATE.COMPLETE) return { allowed: false, reason: 'already_complete' };
  if (result.state === CANDIDATE_STATE.RUNNING) {
    const started = Date.parse(result.started_at || '');
    const age = Number.isFinite(started) ? now - started : Number.POSITIVE_INFINITY;
    if (age < STALE_RUNNING_MS) return { allowed: false, reason: 'in_progress' };
  }
  if (result.state === CANDIDATE_STATE.FAILED && retry !== true) {
    // A retry is a chargeable request. It is never automatic: it happens only when
    // the reviewer asks for that one version again.
    return { allowed: false, reason: 'retry_required' };
  }
  // An editorial version cannot review an original that does not exist yet.
  const candidateId = result.candidate_id;
  const basis = candidateId ? EDITORIAL_BASES[candidateId] : null;
  if (basis) {
    const basisEntry = (round?.order || []).find((row) => row.candidate_id === basis);
    const basisState = basisEntry ? resultFor(round, basisEntry.code)?.state : null;
    if (basisState !== CANDIDATE_STATE.COMPLETE) {
      return { allowed: false, reason: 'original_not_available' };
    }
  }
  return { allowed: true, reason: null };
}

/** Mark one version as started. */
export function markRunning(round, code, now = new Date().toISOString()) {
  const results = { ...(round.results || {}) };
  results[code] = {
    ...(results[code] || {}),
    state: CANDIDATE_STATE.RUNNING,
    started_at: now,
    completed_at: null,
    unavailable_reason: null,
  };
  return {
    ...round,
    results,
    status: round.status === ROUND_STATE.DRAFT ? ROUND_STATE.RUNNING : round.status,
    started_at: round.started_at || now,
  };
}

/**
 * Record one version's outcome. A failed version keeps its reason and stays
 * retryable; a completed version keeps its sections and the metadata the reveal
 * will state.
 */
export function recordCandidate(round, code, record, now = new Date().toISOString()) {
  const results = { ...(round.results || {}) };
  const previous = results[code] || {};
  const produced = record?.skipped !== true
    && record?.provider_failed !== true
    && Array.isArray(record?.sections)
    && record.sections.length > 0;

  const provider = record?.provider_metadata || null;
  const usage = record?.usage || null;

  results[code] = {
    ...previous,
    state: produced ? CANDIDATE_STATE.COMPLETE : CANDIDATE_STATE.FAILED,
    completed_at: now,
    unavailable_reason: produced
      ? null
      : (record?.provider_error || record?.reason || 'no_draft_returned'),
    // ── the reveal's evidence, stored but never shown before it ──
    candidate_id: previous.candidate_id,
    label: record?.label ?? null,
    provider: record?.provider ?? null,
    requested_model: record?.requested_model ?? null,
    returned_model: provider?.returned_model ?? null,
    reasoning_effort: record?.reasoning_effort ?? null,
    reasoning_honoured: record?.reasoning_effort
      ? (provider?.reasoning_dropped === true ? 'dropped' : (provider?.reasoning_effort ? 'honoured' : null))
      : null,
    brief: record?.brief ?? null,
    prompt_profile: record?.prompt_profile ?? null,
    editorial: record?.editorial === true,
    editorial_basis: previous.editorial_basis ?? null,
    editorial_outcome: record?.editorial_outcome ?? null,
    editorial_duration_ms: record?.editorial_duration_ms ?? null,
    duration_ms: provider?.duration_ms ?? null,
    prompt_size: record?.prompt_size ?? null,
    usage,
    cost: record?.cost ?? null,
    editorial_usage: record?.editorial_usage ?? null,
    editorial_cost: record?.editorial_cost ?? null,
    valid: record?.valid === true,
    violations: Array.isArray(record?.violations) ? record.violations.slice(0, 12) : [],
    verification_reasons: Array.isArray(record?.verification_reasons) ? record.verification_reasons : [],
    // The words. The editorial versions keep their original beside the revision.
    // Keep exact validated claims and optional omissions server-side for a dependent edit.
    validated_draft: produced && record.valid === true && !record.editorial && record.draft
      ? { contract_version: record.draft.contract_version, pack_fingerprint: record.draft.pack_fingerprint,
          sections: record.draft.sections } : null,
    sections: produced ? record.sections : null,
    original_sections: Array.isArray(record?.original?.sections) ? record.original.sections : null,
  };

  const progress = roundProgress({ ...round, results });
  const settled = progress.pending === 0 && progress.running === 0;
  return {
    ...round,
    results,
    status: settled ? ROUND_STATE.COMPLETE : ROUND_STATE.RUNNING,
    completed_at: settled ? now : round.completed_at,
    chargeable_calls: (round.chargeable_calls || 0) + (record?.chargeable === false ? 0 : 1),
  };
}

/** Store the reviewer's sheets, comments and favourite. */
export function recordScoring(round, { sheets = [], preferredCode = null, now = new Date().toISOString() } = {}) {
  return {
    ...round,
    scoring: Array.isArray(sheets) ? sheets : [],
    preferred_code: preferredCode || round.preferred_code || null,
    status: round.status === ROUND_STATE.REVEALED ? ROUND_STATE.REVEALED : ROUND_STATE.REVIEWED,
    reviewed_at: now,
  };
}

/** Mark the round revealed. The key is only ever returned with this state. */
export function markRevealed(round, now = new Date().toISOString()) {
  return { ...round, revealed: true, revealed_at: now, status: ROUND_STATE.REVEALED };
}

/**
 * The reveal: every version, and what it actually was.
 *
 * @param {Object} round
 * @returns {Array<Object>}
 */
export function revealRows(round) {
  const order = Array.isArray(round?.order) ? round.order : [];
  const results = round?.results || {};
  return order.map((entry) => {
    const result = results[entry.code] || {};
    return {
      code: entry.code,
      candidate_id: entry.candidate_id,
      label: result.label ?? null,
      provider: result.provider ?? null,
      requested_model: result.requested_model ?? null,
      returned_model: result.returned_model ?? null,
      brief: result.brief ?? null,
      editorial: result.editorial === true,
      editorial_basis: result.editorial_basis ?? null,
      editorial_outcome: result.editorial_outcome ?? null,
      reasoning_effort: result.reasoning_effort ?? null,
      reasoning_honoured: result.reasoning_honoured ?? null,
      prompt_characters: result.prompt_size?.characters ?? null,
      prompt_estimated_tokens: result.prompt_size?.estimated_tokens ?? null,
      generation_ms: result.duration_ms ?? null,
      editorial_ms: result.editorial_duration_ms ?? null,
      usage: result.usage ?? null,
      editorial_usage: result.editorial_usage ?? null,
      cost: result.cost ?? null,
      editorial_cost: result.editorial_cost ?? null,
      valid: result.valid === true,
      violation_count: Array.isArray(result.violations) ? result.violations.length : null,
      state: result.state ?? CANDIDATE_STATE.PENDING,
      unavailable_reason: result.unavailable_reason ?? null,
    };
  });
}

/** The answer key on its own, for the server to hold. */
export function answerKey(round) {
  const order = Array.isArray(round?.order) ? round.order : [];
  return Object.fromEntries(order.map((entry) => [entry.code, { candidate_id: entry.candidate_id }]));
}

/** Rounds that are older than the retention window. */
export function expiredRoundIds(rounds = [], { now = Date.now(), days = ROUND_RETENTION_DAYS } = {}) {
  const cutoff = now - days * 24 * 60 * 60 * 1000;
  return (Array.isArray(rounds) ? rounds : [])
    .filter((round) => {
      const created = Date.parse(round?.created_at || round?.started_at || '');
      return Number.isFinite(created) && created < cutoff;
    })
    .map((round) => round.round_id)
    .filter(Boolean);
}

export default newRound;
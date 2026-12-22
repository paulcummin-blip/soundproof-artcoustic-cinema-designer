import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { resolveAccountAccess } from '../../shared/accountAccessAuthority.js';
import { COMPARISON_FIXTURES, comparisonFixture, fixtureBriefing } from '../../shared/adiWriter/comparisonFixtures.js';
import { evaluationAccess } from '../../shared/adiWriter/evaluationAccess.js';
import {
  MODEL_TRIAL,
  EDITORIAL_BASES,
  PRODUCTION_WRITER_MODEL,
  VERIFIED_GATEWAY_MODELS,
  evaluationCandidate,
  verifyCandidate,
} from '../../shared/adiWriter/writerEvaluationCatalogue.js';
import { runEvaluationCandidate } from '../../shared/adiWriter/writerEvaluationRunner.js';
import {
  SCORE_MAX,
  SCORE_MIN,
  SCORING_CRITERIA,
  aggregateScores,
  anonymousExportDocument,
  blindRound,
  validateScoreSheet,
} from '../../shared/adiWriter/blindAcceptance.js';
import {
  ROUND_RETENTION_DAYS,
  ROUND_STATE,
  canRunCandidate,
  expiredRoundIds,
  markRevealed,
  markRunning,
  newRound,
  nextCandidateCode,
  recordCandidate,
  recordScoring,
  resultFor,
  revealRows,
  roundProgress,
} from '../../shared/adiWriter/evaluationRound.js';
import {
  OPENAI_API_KEY_SECRET,
  OPENAI_REASONING_EFFORTS,
  hasOpenAiCredential,
  listOpenAiModels,
  resolveOpenAiPremiumModel,
  writingCapableModels,
} from '../../shared/adiWriter/openAiProvider.js';
import { measureWriterPayload } from '../../shared/adiWriter/conciseWriterInput.js';

/**
 * ADI-WRITER-02A. The internal commercial-writer comparison — master admin only.
 *
 * The comparison is a ROUND: created once, filled one candidate at a time, scored
 * blind, then revealed. Every action is here, and only this function can write a
 * round, so the browser can never see a candidate identity before the reveal.
 *
 *   plan          — readiness only. No completion requested, nothing written.
 *   start         — fix the version order for a fixture, before anything is
 *                   generated. Writes the round; makes no provider call.
 *   run_candidate — generate ONE version of a round. Idempotent: a completed version
 *                   is never regenerated and a version that is already running is
 *                   never started twice, so a double click or a duplicate request
 *                   cannot buy a second chargeable call.
 *   round         — the blinded view of a round: versions, words, validity, progress.
 *   score         — save the reviewer's sheets, comments and favourite.
 *   export        — the anonymous document, for an independent editorial opinion.
 *   reveal        — the answer key and the full metadata, after assessment.
 *   purge         — delete one round.
 *
 * NOTHING IS WRITTEN ANYWHERE ELSE. No project, no proposal, no report narrative, no
 * issued document, and no change to the Production writer's configuration: the
 * Production writer's model is READ from its own configuration authority and used
 * explicitly as the control.
 *
 * THE OPENAI CREDENTIAL IS READ SERVER-SIDE and is never returned, logged or included
 * in a response: the response states only whether it is configured.
 */

/** Read a secret from whichever environment this runtime provides. */
function readSecret(name: string): string | null {
  try {
    const fromRuntime = typeof Deno !== 'undefined' ? Deno.env.get(name) : undefined;
    if (fromRuntime) return fromRuntime;
  } catch {
    // Not the Deno runtime: fall through.
  }
  try {
    const fromProcess = typeof process !== 'undefined' ? process.env?.[name] : undefined;
    return fromProcess || null;
  } catch {
    return null;
  }
}

const ROUND_ENTITY = 'AdiWriterEvaluationRound';

/** The fixed access-reason vocabulary a refusal may report. Nothing else is passed on. */
const SAFE_ACCESS_REASON = /^[A-Z][A-Z_]{2,39}$/;
const REPORTABLE_ACCESS_LEVELS = ['FULL_ACCESS', 'SOUND_PROOF_ONLY', 'PRICE_LIST_ONLY'];

function newCorrelationId(): string {
  try {
    const id = globalThis.crypto?.randomUUID?.();
    if (id) return id;
  } catch {
    // Fall through to a time-based identifier.
  }
  return `wrx-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

/**
 * ADI-WRITER-02B.1. The refusal a request receives when the server-resolved access
 * context is not a master administrator.
 *
 * It carries a fixed-vocabulary code, so the browser can tell a confirmed function
 * refusal from a platform-level rejection instead of reading one generic status text
 * for both, and it states where access resolution stopped. It grants nothing, widens
 * nothing, and contains no credential, token, email address, account name or stack.
 */
function refusalResponse(accessContext: any, message: string, status: number) {
  const reason = typeof accessContext?.reason === 'string' && SAFE_ACCESS_REASON.test(accessContext.reason)
    ? accessContext.reason
    : null;
  const level = accessContext?.accessLevel;
  return Response.json({
    ok: false,
    error: message,
    code: 'MASTER_ADMIN_REQUIRED',
    access_reason: reason,
    resolved_access_level: REPORTABLE_ACCESS_LEVELS.includes(level) ? level : null,
    correlation_id: newCorrelationId(),
  }, { status });
}

/** The provider readiness every action reports. No credential value, ever. */
async function resolveReadiness({ apiKey, fetchImpl, preference = [] }: any) {
  const credentialPresent = hasOpenAiCredential(apiKey);
  let availableModels: Array<string> = [];
  let discoveryError: string | null = null;
  if (credentialPresent) {
    const discovery = await listOpenAiModels({ apiKey, fetchImpl });
    availableModels = discovery.models;
    discoveryError = discovery.error;
  }
  const resolved = credentialPresent
    ? resolveOpenAiPremiumModel({ available: availableModels, preference })
    : { model: null, rule: 'no_credential', considered: [] };

  return {
    credentialPresent,
    resolvedModel: resolved.model,
    report: {
      openai_credential_configured: credentialPresent,
      openai_secret_name: OPENAI_API_KEY_SECRET,
      openai_models_discovered: availableModels.length,
      openai_writing_models: writingCapableModels(availableModels).slice(0, 12),
      openai_premium_model: resolved.model,
      openai_premium_model_rule: resolved.rule,
      openai_model_discovery_error: discoveryError,
      openai_reasoning_efforts: OPENAI_REASONING_EFFORTS,
      production_writer_model: PRODUCTION_WRITER_MODEL,
      gateway_models_verified: VERIFIED_GATEWAY_MODELS,
    },
  };
}

/** Every candidate, with whether it can run and why not. */
function candidateReadiness({ credentialPresent, resolvedModel }: any) {
  return MODEL_TRIAL.map((candidate) => ({
    ...candidate,
    verification: verifyCandidate(candidate, {
      openAiCredentialPresent: credentialPresent,
      resolvedOpenAiModel: resolvedModel,
    }),
  }));
}

async function loadRound(base44: any, roundId: string) {
  if (!roundId) return null;
  const found = await base44.entities[ROUND_ENTITY].filter({ round_id: roundId }, { limit: 1 });
  const items = Array.isArray(found) ? found : (found?.items || []);
  return items[0] || null;
}

/** The round as the browser may see it: versions, words, validity, progress. */
function presentRound(round: any) {
  const blinded = blindRound({ order: round.order, results: round.results });
  const scoring = aggregateScores({ sheets: round.scoring || [], results: round.results });
  return {
    round_id: round.round_id,
    fixture_id: round.fixture_id,
    fixture_label: round.fixture_label,
    fixture_summary: round.fixture_summary || null,
    status: round.status,
    progress: roundProgress(round),
    versions: blinded,
    // The reviewer's own input, returned so a refresh reopens the same sheets. It
    // holds no identity: a version number, nine scores, a comment and a reason.
    sheets: Array.isArray(round.scoring) ? round.scoring : [],
    scoring: { rows: scoring.rows, excluded: scoring.excluded },
    preferred_code: round.preferred_code || null,
    revealed: round.revealed === true,
    next_code: nextCandidateCode(round),
    chargeable_calls: round.chargeable_calls || 0,
    editorial_bases: round.editorial_bases || EDITORIAL_BASES,
    created_at: round.created_at || null,
    completed_at: round.completed_at || null,
    provider_snapshot: round.provider_snapshot || null,
  };
}

export default async function (req: any) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const accessContext = await resolveAccountAccess(base44, user);
    const access = evaluationAccess(accessContext);
    if (!access.allowed) {
      return refusalResponse(accessContext, access.message, access.status);
    }

    const body = await req.json().catch(() => ({}));
    const action = typeof body?.action === 'string' ? body.action : 'plan';
    const apiKey = readSecret(OPENAI_API_KEY_SECRET);
    const fetchImpl = typeof fetch === 'function' ? fetch : null;
    const preference = Array.isArray(body?.model_preference) ? body.model_preference : [];
    const readiness = await resolveReadiness({ apiKey, fetchImpl, preference });
    const candidates = candidateReadiness(readiness);

    /* ── PLAN: what can be run. No completion, nothing written. ── */
    if (action === 'plan') {
      return Response.json({
        ok: true,
        action: 'plan',
        chargeable_requests_made: 0,
        ...readiness.report,
        fixtures: COMPARISON_FIXTURES.map((fixture) => ({
          id: fixture.id,
          label: fixture.label,
          provenance: fixture.summary?.provenance || 'illustrative',
          summary: fixture.summary || null,
          // The customer's brief and the recorded design reasons, so the reviewer can
          // check what the writers will be told BEFORE anything is generated.
          briefing: fixtureBriefing(fixture),
          pack_fingerprint: fixture.pack?.pack_fingerprint ?? null,
        })),
        candidates,
        scoring_criteria: SCORING_CRITERIA,
        score_min: SCORE_MIN,
        score_max: SCORE_MAX,
        retention_days: ROUND_RETENTION_DAYS,
      });
    }

    /* ── START: fix the version order before anything is generated ── */
    if (action === 'start') {
      const fixture = comparisonFixture(body?.fixture_id || COMPARISON_FIXTURES[0].id);
      if (!fixture) return Response.json({ error: 'Unknown fixture.' }, { status: 400 });

      const requested = Array.isArray(body?.candidate_ids) && body.candidate_ids.length > 0
        ? body.candidate_ids.filter((id: string) => evaluationCandidate(id))
        : candidates.filter(c => c.verification.usable).map(c => c.id);
      if (requested.length < 2) {
        return Response.json({ error: 'A comparison needs at least two candidates.' }, { status: 400 });
      }

      // Retention: an internal record is kept for the window and no longer.
      const existing = await base44.entities[ROUND_ENTITY].list({ sort: '-created_date', limit: 100 });
      const expired = expiredRoundIds(Array.isArray(existing) ? existing : (existing?.items || []));
      for (const roundId of expired) {
        const stale = await loadRound(base44, roundId);
        if (stale?.id) await base44.entities[ROUND_ENTITY].delete(stale.id);
      }

      const roundId = (globalThis.crypto?.randomUUID?.() || `round-${Date.now()}-${Math.random().toString(16).slice(2)}`);
      const draft = newRound({
        roundId,
        fixture,
        candidateIds: requested,
        userId: user.id,
        userName: user.full_name || user.email || null,
        now: new Date().toISOString(),
      });

      const saved = await base44.entities[ROUND_ENTITY].create({
        round_id: draft.round_id,
        fixture_id: draft.fixture_id,
        fixture_label: draft.fixture_label,
        // Frozen with the round, including what the writers were told, so a reopened
        // round shows exactly what was compared even if the fixture is later revised.
        fixture_summary: { ...(draft.fixture_summary || {}), ...(fixtureBriefing(fixture) || {}) },
        status: ROUND_STATE.DRAFT,
        order: draft.order,
        execution_order: draft.execution_order,
        editorial_bases: draft.editorial_bases,
        results: draft.results,
        scoring: [],
        preferred_code: null,
        revealed: false,
        provider_snapshot: {
          openai_credential_configured: readiness.credentialPresent,
          openai_premium_model: readiness.resolvedModel,
          production_writer_model: PRODUCTION_WRITER_MODEL,
        },
        chargeable_calls: 0,
        created_by_user_id: user.id,
        created_by_name: user.full_name || user.email || null,
        started_at: new Date().toISOString(),
      });

      return Response.json({
        ok: true,
        action: 'start',
        chargeable_requests_made: 0,
        round: presentRound(saved),
      });
    }

    /* ── ROUND: the blinded view of an existing round ── */
    if (action === 'round') {
      const round = await loadRound(base44, body?.round_id);
      if (!round) return Response.json({ error: 'Round not found.' }, { status: 404 });
      return Response.json({
        ok: true,
        action: 'round',
        round: presentRound(round),
        ...(round.revealed === true ? { reveal: revealRows(round) } : {}),
      });
    }

    /* ── RUN ONE VERSION ── */
    if (action === 'run_candidate') {
      let round = await loadRound(base44, body?.round_id);
      if (!round) return Response.json({ error: 'Round not found.' }, { status: 404 });
      const code = typeof body?.code === 'string' ? body.code : '';
      const entry = (round.order || []).find((row: any) => row.code === code);
      if (!entry) return Response.json({ error: 'Unknown version.' }, { status: 400 });

      const gate = canRunCandidate(round, code, { retry: body?.retry === true });
      if (!gate.allowed) {
        // Nothing is generated twice. The caller is handed the current state instead.
        return Response.json({
          ok: true,
          action: 'run_candidate',
          chargeable_requests_made: 0,
          blocked: gate.reason,
          round: presentRound(round),
        });
      }

      const fixture = comparisonFixture(round.fixture_id);
      if (!fixture) return Response.json({ error: 'The round\'s fixture no longer exists.' }, { status: 400 });

      // The intent to run is durable BEFORE the provider is reached, so an
      // interrupted run is visible and cannot be silently repeated.
      round = markRunning(round, code);
      await base44.entities[ROUND_ENTITY].update(round.id, {
        results: round.results,
        status: round.status,
        started_at: round.started_at,
      });

      // An editorial version reviews the original it names, and only that.
      const basis = entry.candidate_id ? EDITORIAL_BASES[entry.candidate_id] : null;
      const basisCode = basis
        ? (round.order || []).find((row: any) => row.candidate_id === basis)?.code
        : null;
      const basisResult = basisCode ? resultFor(round, basisCode) : null;
      const originalDraft = basisResult?.validated_draft ?? null;

      const record = await runEvaluationCandidate({
        fixture,
        candidateId: entry.candidate_id,
        onResponse: async (raw: string, prompt: string) => {
          // Keep only the answer, never transport details. Do not expose raw JSON in blind responses.
          const receipt = { ...round.results[code], raw_response: raw, comparison_prompt: prompt };
          round.results = { ...round.results, [code]: receipt };
          await base44.entities[ROUND_ENTITY].update(round.id, {results: round.results});
        },
        providers: {
          gateway: async ({ prompt, model }: any) => {
            const request = model ? { prompt, model } : { prompt };
            return base44.integrations.Core.InvokeLLM(request);
          },
          openai: { apiKey, fetchImpl, model: readiness.resolvedModel },
        },
        originalDraft,
        originalValid: basisResult?.valid === true,
      });

      round = recordCandidate(round, code, record);
      await base44.entities[ROUND_ENTITY].update(round.id, {
        results: round.results,
        status: round.status,
        completed_at: round.completed_at,
        chargeable_calls: round.chargeable_calls,
      });

      return Response.json({
        ok: true,
        action: 'run_candidate',
        chargeable_requests_made: record?.skipped === true ? 0 : 1,
        round: presentRound(round),
      });
    }

    /* ── SCORE: the reviewer's own judgement ── */
    if (action === 'score') {
      const round = await loadRound(base44, body?.round_id);
      if (!round) return Response.json({ error: 'Round not found.' }, { status: 404 });

      const sheets = Array.isArray(body?.sheets) ? body.sheets : [];
      const codes = new Set((round.order || []).map((row: any) => row.code));
      const kept = [];
      const rejected = [];
      for (const sheet of sheets) {
        if (!codes.has(sheet?.code)) {
          rejected.push({ code: sheet?.code ?? null, reasons: ['unknown_version'] });
          continue;
        }
        const checked = validateScoreSheet(sheet);
        kept.push({
          code: sheet.code,
          scores: sheet.scores || {},
          disqualified: sheet.disqualified === true,
          disqualification_reason: sheet.disqualification_reason || null,
          notes: String(sheet.notes || '').slice(0, 4000),
        });
        if (!checked.usable) rejected.push({ code: sheet.code, reasons: checked.reasons });
      }

      const updated = recordScoring(round, {
        sheets: kept,
        preferredCode: typeof body?.preferred_code === 'string' ? body.preferred_code : null,
      });
      await base44.entities[ROUND_ENTITY].update(round.id, {
        scoring: updated.scoring,
        preferred_code: updated.preferred_code,
        status: updated.status,
        reviewed_at: updated.reviewed_at,
      });

      return Response.json({
        ok: true,
        action: 'score',
        incomplete_sheets: rejected,
        round: presentRound(updated),
      });
    }

    /* ── EXPORT: the anonymous document, for an independent opinion ── */
    if (action === 'export') {
      const round = await loadRound(base44, body?.round_id);
      if (!round) return Response.json({ error: 'Round not found.' }, { status: 404 });
      const fixture = comparisonFixture(round.fixture_id);
      const blinded = blindRound({ order: round.order, results: round.results });
      // No key is passed here, so the document cannot contain one.
      const scoring = aggregateScores({ sheets: round.scoring || [], results: round.results });
      const document = anonymousExportDocument({
        fixture: { id: round.fixture_id, summary: round.fixture_summary },
        blinded,
        scoring,
        preferredCode: round.preferred_code || null,
        generatedAt: new Date().toISOString(),
      });
      return Response.json({
        ok: true,
        action: 'export',
        filename: document.filename,
        text: document.text,
        characters: document.text.length,
        versions_included: blinded.filter((entry) => entry.available).length,
      });
    }

    /* ── REVEAL: the answer key, and what each version actually was ── */
    if (action === 'reveal') {
      let round = await loadRound(base44, body?.round_id);
      if (!round) return Response.json({ error: 'Round not found.' }, { status: 404 });

      if (round.revealed !== true) {
        const revealed = markRevealed(round);
        await base44.entities[ROUND_ENTITY].update(round.id, {
          revealed: true,
          revealed_at: revealed.revealed_at,
          status: revealed.status,
        });
        round = { ...round, revealed: true, revealed_at: revealed.revealed_at, status: revealed.status };
      }

      const scoring = aggregateScores({
        sheets: round.scoring || [],
        key: Object.fromEntries((round.order || []).map((row: any) => [row.code, { candidate_id: row.candidate_id }])),
        results: round.results,
      });

      return Response.json({
        ok: true,
        action: 'reveal',
        revealed_at: round.revealed_at,
        reveal: revealRows(round),
        scoring: { rows: scoring.rows, excluded: scoring.excluded },
        preferred_code: round.preferred_code || null,
      });
    }

    /* ── PURGE: delete one internal record ── */
    if (action === 'purge') {
      const round = await loadRound(base44, body?.round_id);
      if (!round) return Response.json({ error: 'Round not found.' }, { status: 404 });
      await base44.entities[ROUND_ENTITY].delete(round.id);
      return Response.json({ ok: true, action: 'purge', deleted: round.round_id });
    }

    return Response.json({ error: `Unknown action: ${action}` }, { status: 400 });
  } catch (error: any) {
    return Response.json({
      error: error?.message || 'The writer comparison could not be run.',
      code: 'EVALUATION_REQUEST_FAILED',
      correlation_id: newCorrelationId(),
    }, { status: 500 });
  }
}
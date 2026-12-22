import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { resolveAccountAccess } from '../../shared/accountAccessAuthority.js';
import { COMPARISON_FIXTURES } from '../../shared/adiWriter/comparisonFixtures.js';
import {
  EVALUATION_CANDIDATES,
  verifyCandidate,
  VERIFIED_GATEWAY_MODELS,
} from '../../shared/adiWriter/writerEvaluationCatalogue.js';
import { runEvaluationRound } from '../../shared/adiWriter/writerEvaluationRunner.js';
import { blindDrafts } from '../../shared/adiWriter/blindAcceptance.js';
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
 * ADI-WRITER-02. The isolated commercial-writer comparison — master admin only.
 *
 * TWO ACTIONS, and the default makes no chargeable request:
 *
 *   action: 'plan'  (default) — reports every candidate, whether it can be run and
 *     why not, the four frozen fixtures, the OpenAI model the account itself
 *     offers, and the assembled prompt size for each candidate and fixture. No
 *     completion is requested and nothing is written.
 *
 *   action: 'run' — the live comparison. It requires `confirm_live_run: true` in
 *     the request, so it can never be triggered by opening a page or by a retry.
 *     It then makes one provider call per candidate per fixture and returns the
 *     drafts, their validation results, latency, usage, cost where a published
 *     rate was supplied, and the blinded set with its key.
 *
 * NOTHING IS WRITTEN. No entity, no file, no project, no narrative record, and no
 * change to the Production writer configuration. The Production writer's own flag,
 * model and prompt are never read here and never modified.
 *
 * THE OPENAI CREDENTIAL IS READ SERVER-SIDE and is never returned, logged or
 * included in a response: the response states only whether it is configured.
 *
 * NO OPENAI MODEL IS ASSUMED. The account's own model list is read (a metadata
 * request, not an inference) and the premium writing model is resolved from it.
 * The caller may pin an identifier with `model_preference: ['…']`, and a pinned
 * name is still only used if the account lists it.
 */

/**
 * Read a secret from whichever environment this runtime provides. Deno is the
 * function runtime's own store; process.env is the fallback for the local harness.
 */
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

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const accessContext = await resolveAccountAccess(base44, user);
    if (accessContext?.isMasterAdmin !== true) {
      return Response.json({ error: 'Master admin access is required to run the writer comparison.' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const action = typeof body?.action === 'string' ? body.action : 'plan';
    const apiKey = readSecret(OPENAI_API_KEY_SECRET);
    const credentialPresent = hasOpenAiCredential(apiKey);
    const fetchImpl = typeof fetch === 'function' ? fetch : null;
    const preference = Array.isArray(body?.model_preference) ? body.model_preference : [];

    // ── WHICH MODEL? the account's own list decides, never a remembered name ──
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

    const modelReport = {
      openai_credential_configured: credentialPresent,
      openai_secret_name: OPENAI_API_KEY_SECRET,
      openai_models_discovered: availableModels.length,
      openai_writing_models: writingCapableModels(availableModels).slice(0, 12),
      openai_premium_model: resolved.model,
      openai_premium_model_rule: resolved.rule,
      openai_model_discovery_error: discoveryError,
      openai_reasoning_efforts: OPENAI_REASONING_EFFORTS,
    };

    const candidates = EVALUATION_CANDIDATES.map((candidate) => ({
      ...candidate,
      verification: verifyCandidate(candidate, {
        openAiCredentialPresent: credentialPresent,
        resolvedOpenAiModel: resolved.model,
      }),
    }));

    // ── PLAN: what can be run, and how big each request is ──
    if (action !== 'run') {
      return Response.json({
        ok: true,
        action: 'plan',
        chargeable_requests_made: 0,
        // The resolved model leads, because it decides whether D and E can run.
        ...modelReport,
        gateway_models_verified: VERIFIED_GATEWAY_MODELS,
        fixtures: COMPARISON_FIXTURES.map((fixture) => ({
          id: fixture.id,
          label: fixture.label,
          pack_fingerprint: fixture.pack?.pack_fingerprint ?? null,
        })),
        candidates,
      });
    }

    // ── RUN: the live comparison, only on an explicit confirmation ──
    if (body?.confirm_live_run !== true) {
      return Response.json({
        error: 'A live run makes chargeable provider requests. Send confirm_live_run: true to proceed.',
        candidates,
        ...modelReport,
      }, { status: 400 });
    }

    const requestedFixtures = Array.isArray(body?.fixture_ids) && body.fixture_ids.length > 0
      ? COMPARISON_FIXTURES.filter((fixture) => body.fixture_ids.includes(fixture.id))
      : COMPARISON_FIXTURES;
    const requestedCandidates = Array.isArray(body?.candidate_ids) && body.candidate_ids.length > 0
      ? body.candidate_ids
      : EVALUATION_CANDIDATES.map((candidate) => candidate.id);

    const providers = {
      // The platform gateway, exactly as the production writer reaches it, so the
      // gateway candidates measure the gateway rather than a second integration.
      gateway: async ({ prompt, model }) => {
        const request = model ? { prompt, model } : { prompt };
        return base44.integrations.Core.InvokeLLM(request);
      },
      openai: { apiKey, fetchImpl, model: resolved.model },
    };

    const round = await runEvaluationRound({
      fixtures: requestedFixtures,
      candidateIds: requestedCandidates,
      providers,
    });

    const { blinded, key } = blindDrafts(round.records);

    return Response.json({
      ok: true,
      action: 'run',
      generated_at: round.generated_at,
      ...modelReport,
      records: round.records.map((record) => ({
        ...record,
        // The prompt itself is never returned: only its size.
        prompt: undefined,
      })),
      blinded,
      key,
      prompt_sizes: round.records.map((record) => ({
        candidate_id: record.candidate_id,
        fixture_id: record.fixture_id,
        prompt_profile: record.prompt_profile,
        prompt: record.prompt_size || null,
        input: record.input_size || measureWriterPayload(null),
      })),
    });
  } catch (error) {
    return Response.json({ error: error?.message || 'The writer comparison could not be run.' }, { status: 500 });
  }
}
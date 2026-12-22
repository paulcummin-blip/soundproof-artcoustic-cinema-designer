/**
 * ADI-WRITER-02A — the blind comparison, verified end to end without a chargeable call.
 *
 * These tests exercise the round itself: the order fixed before generation, the
 * blinded view, the refusal to generate a version twice, recovery after a refresh,
 * the reviewer's sheets, the anonymous export, and the reveal. A mock transport stands
 * in for every provider, so the suite costs nothing and touches no live project.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SCORING_CRITERIA,
  aggregateScores,
  anonymousExportDocument,
  blindRound,
  scoreSheet,
  validateScoreSheet,
} from '../base44/shared/adiWriter/blindAcceptance.js';
import {
  CANDIDATE_STATE,
  canRunCandidate,
  markRevealed,
  markRunning,
  newRound,
  nextCandidateCode,
  recordCandidate,
  revealRows,
  roundProgress,
} from '../base44/shared/adiWriter/evaluationRound.js';
import {
  EVALUATION_CANDIDATES,
  EVALUATION_PROVIDER,
  EDITORIAL_BASES,
} from '../base44/shared/adiWriter/writerEvaluationCatalogue.js';
import {
  COMPARISON_FIXTURES,
  comparisonFixture,
  fixtureBriefing,
} from '../base44/shared/adiWriter/comparisonFixtures.js';
import { runEvaluationCandidate } from '../base44/shared/adiWriter/writerEvaluationRunner.js';

const FIXTURE = comparisonFixture('osprey-house') || COMPARISON_FIXTURES[0];
const CANDIDATE_IDS = EVALUATION_CANDIDATES.map((candidate) => candidate.id);
const SECTION = { section: 'design_intent', text: 'This cinema is designed for films first, and for music second.' };

function freshRound() {
  return newRound({
    roundId: 'round-blind-01',
    fixture: FIXTURE,
    candidateIds: CANDIDATE_IDS,
    userId: 'user-1',
    userName: 'Reviewer',
    now: '2026-12-22T00:00:00.000Z',
  });
}

/** A round in which every version was produced, through the real recording path. */
function completeRound() {
  let round = freshRound();
  for (const entry of round.order) {
    round = markRunning(round, entry.code);
    round = recordCandidate(round, entry.code, {
      sections: [SECTION],
      valid: true,
      chargeable: true,
      label: `Candidate ${entry.candidate_id}`,
      provider: EVALUATION_PROVIDER.OPENAI_DIRECT,
      requested_model: 'a-model-name',
      provider_metadata: { duration_ms: 1200, returned_model: 'a-model-name' },
    });
  }
  return round;
}

test('the order is fixed before generation and is stable for the round', () => {
  const first = freshRound();
  const second = newRound({ roundId: 'round-blind-01', fixture: FIXTURE, candidateIds: CANDIDATE_IDS });
  assert.deepEqual(
    first.order.map((entry) => entry.candidate_id),
    second.order.map((entry) => entry.candidate_id),
  );
  assert.deepEqual(first.order.map((entry) => entry.code), CANDIDATE_IDS.map((_, index) => `Version ${index + 1}`));
  assert.equal(new Set(first.order.map((entry) => entry.candidate_id)).size, CANDIDATE_IDS.length);
});

test('the blinded view carries no candidate, provider, model or editorial identity', () => {
  const round = completeRound();
  const view = JSON.stringify(blindRound({ order: round.order, results: round.results }));
  for (const forbidden of ['candidate_id', 'provider', 'model', 'editorial', 'brief']) {
    assert.ok(!view.includes(forbidden), `${forbidden} must not reach the reviewer`);
  }
  for (const candidate of EVALUATION_CANDIDATES) {
    assert.ok(!view.includes(candidate.label), `${candidate.label} must not appear`);
    if (candidate.model) assert.ok(!view.includes(candidate.model), `${candidate.model} must not appear`);
  }
});

test('a completed version is never generated a second time', () => {
  let round = freshRound();
  const code = round.order[0].code;
  assert.equal(canRunCandidate(round, code).allowed, true);

  round = markRunning(round, code);
  assert.equal(canRunCandidate(round, code).allowed, false);
  assert.equal(canRunCandidate(round, code).reason, 'in_progress');

  round = recordCandidate(round, code, { sections: [SECTION], valid: true, chargeable: true });
  assert.equal(round.chargeable_calls, 1);
  assert.equal(canRunCandidate(round, code).reason, 'already_complete');
  // Not later, and not with a retry asked for either.
  assert.equal(canRunCandidate(round, code, { retry: true, now: Date.now() + 86400000 }).allowed, false);
});

test('a failed version costs only itself and is retried only on request', () => {
  let round = freshRound();
  const code = round.order[0].code;
  round = markRunning(round, code);
  round = recordCandidate(round, code, { sections: null, provider_error: 'provider refused', chargeable: true });

  assert.equal(round.results[code].state, CANDIDATE_STATE.FAILED);
  assert.equal(canRunCandidate(round, code).reason, 'retry_required');
  assert.equal(canRunCandidate(round, code, { retry: true }).allowed, true);
  // The rest of the round is untouched, and a failed version is never retried by a loop.
  assert.equal(roundProgress(round).failed, 1);
  assert.notEqual(nextCandidateCode(round), code);
});

test('reopening a round never repeats a completed version', () => {
  const round = completeRound();
  const progress = roundProgress(round);
  assert.equal(progress.complete, CANDIDATE_IDS.length);
  assert.equal(progress.pending, 0);
  assert.equal(nextCandidateCode(round), null);
  assert.equal(round.chargeable_calls, CANDIDATE_IDS.length);
});

test('an editorial version is not offered before the draft it reviews exists', () => {
  const round = freshRound();
  const editorial = EVALUATION_CANDIDATES.find((candidate) => candidate.editorial === true);
  assert.ok(editorial, 'the catalogue must contain an editorial candidate');
  assert.ok(EDITORIAL_BASES[editorial.id], 'its basis must be stated before generation');
  const code = round.order.find((entry) => entry.candidate_id === editorial.id).code;
  assert.equal(canRunCandidate(round, code).reason, 'original_not_available');
  assert.notEqual(nextCandidateCode(round), code);
});

test('a half-filled sheet is never averaged, and a disqualification is stated', () => {
  const blank = scoreSheet('Version 1');
  assert.equal(validateScoreSheet(blank).usable, false);

  const full = {
    ...blank,
    scores: Object.fromEntries(SCORING_CRITERIA.map((criterion) => [criterion.key, 8])),
    notes: 'Reads well and answers the brief.',
  };
  assert.equal(validateScoreSheet(full).usable, true);

  const disqualified = {
    code: 'Version 2',
    scores: {},
    disqualified: true,
    disqualification_reason: 'Stated a result the evidence does not carry.',
    notes: '',
  };
  assert.equal(validateScoreSheet(disqualified).usable, true);
  assert.equal(validateScoreSheet({ ...disqualified, disqualification_reason: '' }).usable, false);

  const aggregate = aggregateScores({ sheets: [full, disqualified] });
  assert.equal(aggregate.rows.length, 1);
  assert.equal(aggregate.excluded.length, 1);
  assert.equal(aggregate.rows[0].total, SCORING_CRITERIA.length * 8);
  // No key was passed, so no candidate identity can be aggregated.
  assert.ok(!('candidate_id' in aggregate.rows[0]));
});

test('the anonymous export identifies nobody and carries the brief', () => {
  const round = completeRound();
  const blinded = blindRound({ order: round.order, results: round.results });
  const briefing = fixtureBriefing(FIXTURE) || {};
  const document = anonymousExportDocument({
    fixture: { id: FIXTURE.id, summary: { ...(FIXTURE.summary || {}), ...briefing } },
    blinded,
    generatedAt: '2026-12-22T10:00:00.000Z',
  });

  // The document states each version as a heading, in capitals.
  assert.ok(document.text.includes('VERSION 1'));
  assert.ok(document.text.includes(`VERSION ${CANDIDATE_IDS.length}`));
  for (const heading of blinded[0].sections) {
    assert.ok(document.text.includes(heading.label), `${heading.label} must be in the export`);
  }
  if (briefing.customer_brief) {
    assert.ok(document.text.includes(briefing.customer_brief.slice(0, 40)));
  }
  for (const candidate of EVALUATION_CANDIDATES) {
    assert.ok(!document.text.includes(candidate.label), `${candidate.label} must not be exported`);
    if (candidate.model) assert.ok(!document.text.includes(candidate.model));
  }
  assert.ok(!document.text.includes('a-model-name'));
});

test('the reveal is the only thing that names a version', () => {
  const round = completeRound();
  assert.ok(!JSON.stringify(blindRound({ order: round.order, results: round.results })).includes('Candidate'));
  const revealed = markRevealed(round);
  assert.equal(revealed.status, 'revealed');
  const rows = revealRows(revealed);
  assert.equal(rows.length, CANDIDATE_IDS.length);
  assert.ok(rows.every((row) => typeof row.candidate_id === 'string' && row.candidate_id.length > 0));
});

test('each candidate costs exactly one provider request, through a mock transport', async () => {
  const drafts = EVALUATION_CANDIDATES.filter(
    (candidate) => !candidate.editorial && candidate.provider !== EVALUATION_PROVIDER.OPENAI_DIRECT,
  );
  assert.ok(drafts.length > 0, 'the catalogue must contain a gateway candidate');

  let calls = 0;
  const providers = {
    gateway: async ({ prompt }) => {
      calls += 1;
      assert.equal(typeof prompt, 'string');
      assert.ok(prompt.length > 200, 'the writer prompt must be real');
      return '{"sections": []}';
    },
  };

  for (const candidate of drafts) {
    await runEvaluationCandidate({ fixture: FIXTURE, candidateId: candidate.id, providers });
  }
  assert.equal(calls, drafts.length);
});

test('with no transport supplied nothing is generated at all', async () => {
  const draft = EVALUATION_CANDIDATES.find(
    (candidate) => !candidate.editorial && candidate.provider !== EVALUATION_PROVIDER.OPENAI_DIRECT,
  );
  const record = await runEvaluationCandidate({ fixture: FIXTURE, candidateId: draft.id, providers: {} });
  assert.equal(record.sections ?? null, null);
  assert.ok(record.provider_failed === true || record.skipped === true);
});
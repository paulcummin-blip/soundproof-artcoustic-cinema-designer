/**
 * Design Context simplification — question discovery against existing evidence.
 *
 * Covers: a design needing no dialogue, a design with one meaningful question,
 * suppression by ADI's own applied recommendations, the Client Brief and the
 * Installer's Comments, suppression by an existing saved answer, and that only
 * the single most relevant question is presented.
 *
 * Pure: no React, no SDK, no provider calls.
 */
import { describe, it, expect } from 'vitest';

import { discoverDeterministicQuestions } from '../base44/shared/designContext/designContextDiscovery.js';
import { partitionByDecisionCurrency, confirmedDecisions } from '../base44/shared/designContext/designContextModel.js';
import { decisionKeyForQuestion } from '../base44/shared/designContext/designContextDecisionIdentity.js';
import {
  adiRecommendedAreas,
  existingEvidenceAnswering,
  selectQuestionToPresent,
  clientBriefText,
  EXISTING_EVIDENCE_SOURCE,
} from '../base44/shared/designContext/designContextExistingEvidence.js';

const ROOM = { widthM: 5, lengthM: 6, heightM: 2.6 };
const seatsAt = (y) => [1.5, 2.5, 3.5].map((x, i) => ({ id: `s${i}`, x, y, row: 1 }));
const versionWith = (state) => ({ id: 'v1', project_id: 'p1', version_number: 1, design_state: { roomDims: ROOM, ...state } });

// Seating well forward of the rear wall: one meaningful question.
const forwardSeating = () => versionWith({ seatingPositions: seatsAt(2.2) });
// Seating comfortably close to the rear wall in a short room: nothing to ask.
const settledSeating = () => versionWith({ seatingPositions: seatsAt(4.9) });

const adiSeatingProvenance = { stageKey: 'seating_positions', candidateId: 'c1', baselineFingerprint: 'a', appliedFingerprint: 'b' };
const appliedLever = (leverKey, extra = {}) => ({
  runId: 'r1', leverKey, direction: 'to', undoneAt: null, beforeValues: [{ lever: leverKey }],
  verification: { status: 'verified' }, ...extra,
});
const briefWith = (summary) => JSON.stringify({ summary, revision: 'rev1' });

describe('a design that needs no dialogue', () => {
  it('finds no question and presents nothing', () => {
    const questions = discoverDeterministicQuestions(settledSeating(), null);
    expect(questions).toEqual([]);
    expect(selectQuestionToPresent(questions, { version: settledSeating() })).toEqual({ presented: [], deferred: [], covered: [] });
  });
});

describe('a design with one meaningful question', () => {
  it('presents exactly that question', () => {
    const version = forwardSeating();
    const questions = discoverDeterministicQuestions(version, null);
    expect(questions.map((q) => q.question_id)).toEqual(['seating_forward_of_rear_wall']);
    const result = selectQuestionToPresent(questions, { version });
    expect(result.presented).toHaveLength(1);
    expect(result.deferred).toEqual([]);
    expect(result.covered).toEqual([]);
  });

  it('presents only the first when several are open and defers the rest, never treating them as answered', () => {
    const questions = [
      { question_id: 'a', area: 'layout', question: 'A?' },
      { question_id: 'b', area: 'screen', question: 'B?' },
    ];
    const result = selectQuestionToPresent(questions, { version: versionWith({}) });
    expect(result.presented.map((q) => q.question_id)).toEqual(['a']);
    expect(result.deferred.map((q) => q.question_id)).toEqual(['b']);
    expect(result.covered).toEqual([]);
  });
});

describe('questions already answered by ADI\'s own recommendations', () => {
  const question = discoverDeterministicQuestions(forwardSeating(), null)[0];

  it('does not ask about seating ADI applied through Improve Bass Seating Position', () => {
    const version = versionWith({ seatingPositions: seatsAt(2.2), applied_seating_provenance: adiSeatingProvenance });
    expect(adiRecommendedAreas(version).has('seating')).toBe(true);
    expect(existingEvidenceAnswering(question, { version })).toBe(EXISTING_EVIDENCE_SOURCE.ADI_RECOMMENDATION);
    expect(selectQuestionToPresent([question], { version }).presented).toEqual([]);
  });

  it('does not ask about subwoofer placement ADI applied from the optimisation plan', () => {
    const version = versionWith({ optimiser_plan: { appliedLeverRecords: [appliedLever('placement')] } });
    const subQuestion = { question_id: 'sub_unusual', area: 'subwoofers', question: 'Why there?' };
    expect(existingEvidenceAnswering(subQuestion, { version })).toBe(EXISTING_EVIDENCE_SOURCE.ADI_RECOMMENDATION);
    // The same recommendation does not cover an unrelated area.
    expect(existingEvidenceAnswering(question, { version })).toBe(null);
  });

  it('asks again once the designer has undone the ADI change: it is then their own design', () => {
    const version = versionWith({ optimiser_plan: { appliedLeverRecords: [appliedLever('placement', { undoneAt: '2026-12-01T00:00:00Z' })] } });
    expect(adiRecommendedAreas(version).size).toBe(0);
  });

  it('never infers an ADI recommendation from matching coordinates alone', () => {
    const version = versionWith({ seatingPositions: seatsAt(2.2), optimiser_plan: { recommended: { seating: seatsAt(2.2) } } });
    expect(adiRecommendedAreas(version).size).toBe(0);
    expect(existingEvidenceAnswering(question, { version })).toBe(null);
  });

  it('ignores incomplete provenance', () => {
    const version = versionWith({ applied_seating_provenance: { stageKey: 'seating_positions' } });
    expect(adiRecommendedAreas(version).size).toBe(0);
  });
});

describe('questions already answered by the Client Brief or Installer\'s Comments', () => {
  const question = discoverDeterministicQuestions(forwardSeating(), null)[0];
  const version = forwardSeating();

  it('does not ask when the Client Brief states a reason for the seating position', () => {
    const project = { approved_client_brief: briefWith({ considerations: 'The seating is kept forward of the rear wall because the client wants a bar area behind it.' }) };
    expect(clientBriefText(project)).toContain('bar area');
    expect(existingEvidenceAnswering(question, { version, project })).toBe(EXISTING_EVIDENCE_SOURCE.CLIENT_BRIEF);
  });

  it('still asks when the Client Brief only mentions the subject without a reason', () => {
    const project = { approved_client_brief: briefWith({ project: 'A seating area for five.' }) };
    expect(existingEvidenceAnswering(question, { version, project })).toBe(null);
  });

  it('an unreadable or absent Client Brief never suppresses a question', () => {
    expect(clientBriefText({ approved_client_brief: 'not json' })).toBe('');
    expect(clientBriefText({})).toBe('');
    expect(existingEvidenceAnswering(question, { version, project: {} })).toBe(null);
  });

  it('does not ask when the Installer\'s Comments explain the decision', () => {
    const installerText = 'The seating is kept forward of the rear wall because the cabinetry run behind it needs circulation space.';
    expect(existingEvidenceAnswering(question, { version, installerText })).toBe(EXISTING_EVIDENCE_SOURCE.INSTALLER_COMMENTS);
  });
});

describe('questions already answered by saved Design Context', () => {
  it('a saved answer suppresses the question; a changed design asks again; reopening asks nothing new', () => {
    const version = forwardSeating();
    const [question] = discoverDeterministicQuestions(version, null);
    const saved = { question_id: question.question_id, status: 'answered', answer: 'A bar sits behind the seats.',
      decision_fingerprint: question.decision_fingerprint };

    // Reopen with the same design: the confirmed decision is suppressed, nothing is asked.
    const { current, stale } = partitionByDecisionCurrency([saved], [question]);
    expect(stale).toEqual([]);
    const suppress = confirmedDecisions(current);
    const open = [question].filter((q) => !suppress.has(decisionKeyForQuestion(q)));
    expect(selectQuestionToPresent(open, { version }).presented).toEqual([]);

    // The design materially changes: the same question comes back for reconfirmation.
    const moved = discoverDeterministicQuestions(versionWith({ seatingPositions: seatsAt(1.2) }), null)[0];
    expect(moved.decision_fingerprint).not.toBe(saved.decision_fingerprint);
    expect(partitionByDecisionCurrency([saved], [moved]).stale).toHaveLength(1);
  });
});
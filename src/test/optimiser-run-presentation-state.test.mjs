// optimiser-run-presentation-state.test.mjs
// ---------------------------------------------------------------------------
// Regression tests for the ADI optimiser run-result contradiction.
//
// The status pill and the body must come from ONE resolved presentation state,
// generic ADI diagnosis must never produce an available recommendation, a
// completed no-winner run must keep its evidence, a rejected candidate must
// never be offered for application, and running the optimiser must not change
// the design.
// ---------------------------------------------------------------------------

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  OPTIMISER_LEVER,
  OPTIMISER_LEVER_EVIDENCE,
  OPTIMISER_PLAN_STATUS,
  OPTIMISER_PLAN_VERSION,
  OPTIMISER_TERMINAL_OUTCOME,
} from '../components/room/bass/optimiserPlan/optimiserPlanConstants.js';
import { resolveOptimiserPlanStatus } from '../components/room/bass/optimiserPlan/resolveOptimiserPlanStatus.js';
import {
  buildActionableOptimiserRunSummary,
  buildOptimiserRunEvidence,
} from '../components/room/bass/optimiserPlan/buildOptimiserRunEvidence.js';
import { resolveLeverVerdict } from '../components/room/bass/optimiserPlan/optimiserLeverVerdict.js';
import { serializeOptimiserPlan } from '../components/room/bass/optimiserPlan/optimiserPlanPersistence.js';
import {
  OPTIMISER_PRESENTATION_STATE,
  hasApplicableEvaluatedLever,
  resolveOptimiserPresentationState,
} from '../components/room/bass/optimiserPlan/resolveOptimiserPresentationState.js';
import {
  OPTIMISER_RETEST_DETAIL,
  OPTIMISER_RETEST_MESSAGE,
} from '../components/room/bass/optimiserPlan/optimiserFailureReason.js';

const here = dirname(fileURLToPath(import.meta.url));
const SRC = join(here, '..');
const read = (path) => readFileSync(join(SRC, path), 'utf8');

const FINGERPRINT = 'marquee-home-design-fingerprint';
const GENERIC_ADVICE =
  'Try placement, delay, polarity, gain, or additional or alternative subwoofer positions before applying EQ.';

/** Marquee Home's recorded outcome: full search, no confirmed winner. */
const MARQUEE_RUN = {
  selection: {
    winner: null,
    canonicalJobsRun: 22,
    confirmedResults: [],
    currentResult: {
      candidateId: 'current',
      achievedP20VariationDb: 12.24,
      achievedP20Level: 'L1',
      perSeatP20: [{ seatId: 'seat-r1-c2', variationDbRaw: 12.2436, worstFrequencyHz: 73.4432 }],
    },
  },
  diagnostics: {
    stages: [
      {
        name: 'Placement',
        candidatesEvaluated: { generated: 40, screened: 20, promotedToV2: 9, confirmed: 9 },
        significance: 'none',
        bestScoreAfter: { p19VariationDb: 4.1, p20VariationDb: 10.34, p20Level: 'L1' },
        winningCandidate: { candidateId: 'stage2-provisional-1' },
      },
      { name: 'Polarity', candidatesEvaluated: { proxySearches: 12 }, significance: 'none' },
      {
        name: 'Delay',
        candidatesEvaluated: { coarse: 6, fine: 4, retained: 4, confirmed: 4 },
        significance: 'none',
        bestScoreAfter: { p19VariationDb: 4.4, p20VariationDb: 11.02, p20Level: 'L1' },
        winningCandidate: { candidateId: 'delay-candidate-1' },
      },
      {
        name: 'Gain',
        candidatesEvaluated: { coarse: 5, fine: 3, retained: 3, confirmed: 3 },
        significance: 'none',
        bestScoreAfter: { p19VariationDb: 4.6, p20VariationDb: 11.4, p20Level: 'L1' },
        winningCandidate: { candidateId: 'gain-candidate-1' },
      },
      { name: 'Phase', candidatesEvaluated: { confirmed: 0 }, significance: 'none' },
      { name: 'Final EQ', candidatesEvaluated: { confirmed: 17 }, significance: 'none' },
    ],
    currentResult: { candidateId: 'current', score: { p20VariationDb: 12.24, p20Level: 'L1' } },
    topCandidatesForWinningStage: [
      { candidateId: 'stage2-provisional-1', candidateKind: 'position', score: { p20VariationDb: 10.34, p20Level: 'L1', p19VariationDb: 4.1 }, polarity: [1] },
      { candidateId: 'stage2-provisional-2', candidateKind: 'position', score: { p20VariationDb: 11.02, p20Level: 'L1', p19VariationDb: 4.4 }, polarity: [1] },
    ],
  },
  identity: {
    projectId: 'marquee-home',
    versionId: 'v1',
    designFingerprint: FINGERPRINT,
    resultFingerprint: 'result-fp-1',
  },
};

const marqueePlanView = () => resolveOptimiserPlanStatus({
  plan: serializeOptimiserPlan(buildOptimiserRunEvidence(MARQUEE_RUN)),
  currentDesignFingerprint: FINGERPRINT,
  instances: [],
});

/** A current plan holding one genuinely evaluated, applicable lever. */
const planWithEvaluatedDelay = () => ({
  planVersion: OPTIMISER_PLAN_VERSION,
  savedAt: '2026-09-30T10:00:00.000Z',
  recordKind: 'plan',
  projectId: 'marquee-home',
  versionId: 'v1',
  designFingerprint: FINGERPRINT,
  resultFingerprint: 'result-fp-2',
  candidateId: 'delay-candidate-1',
  baseline: { p20VariationDb: 12.24 },
  levers: {
    [OPTIMISER_LEVER.DELAY]: {
      lever: OPTIMISER_LEVER.DELAY,
      evidenceStatus: OPTIMISER_LEVER_EVIDENCE.EVALUATED,
      evaluated: true,
      notEvaluated: false,
      sourceCandidateId: 'delay-candidate-1',
      changes: [{ lever: OPTIMISER_LEVER.DELAY, subId: 'sub-rear-right', label: 'Rear sub 2', fromMs: 0, toMs: 4.5 }],
      effect: { p20VariationDb: 9.8, p20DeltaDb: -2.44, worstSeatId: 'seat-r1-c2' },
      reason: 'Aligns the rear subwoofer with the front pair at the RSP.',
      tradeOff: null,
    },
  },
  individualEffectsEvaluated: true,
  leverDecisions: {},
  notes: [],
});

/** The design the plan belongs to: one rear subwoofer at 0.0 ms delay. */
const PLAN_INSTANCES = [{ id: 'sub-rear-right', delayMs: 0, gainDb: 0, polarity: 1, enabled: true }];

const planViewFor = (plan, instances = PLAN_INSTANCES) => resolveOptimiserPlanStatus({
  plan,
  currentDesignFingerprint: FINGERPRINT,
  instances,
});

describe('TEST 1: generic advice with no saved plan', () => {
  it('resolves to Optimisation required with no Recommendation available label and no Apply', () => {
    const planView = planViewFor(null);
    // Generic diagnosis is passed as diagnosis only — it can never make a
    // change available.
    const state = resolveOptimiserPresentationState({
      planView,
      actionable: { available: false, reason: GENERIC_ADVICE },
    });

    expect(state.state).toBe(OPTIMISER_PRESENTATION_STATE.NO_RUN);
    expect(state.statusLabel).toBe('Optimisation required');
    expect(state.showApply).toBe(false);
    expect(state.statusLabel).not.toBe('Recommendation available');
    expect(state.actionLabel).toBe('OPTIMISE BASS');
  });

  it('never renders the ADI recommendation pill outside the available state', () => {
    const source = read('components/room/bass/optimiseWorkflow/AdiRecommendation.jsx');
    // ONE card, driven by the canonical resolver: the status pill, the copy, the
    // evidence and the Apply controls all come from the resolved presentation
    // state, so no second recommendation pill can be rendered beside it.
    expect(source).toMatch(/presentation=\{optimiserPresentation\}/);
    expect((source.match(/<AdiOptimisationJourney/g) || []).length).toBe(1);
    expect(source).not.toContain('Recommended Improvement');
  });
});

describe('TEST 2: completed run with no credible winner', () => {
  it('resolves to No Improvements Found with the run evidence and no Apply', () => {
    const planView = marqueePlanView();
    const state = resolveOptimiserPresentationState({ planView, actionable: { available: false } });

    expect(planView.status).toBe(OPTIMISER_PLAN_STATUS.NO_USEFUL_IMPROVEMENT);
    expect(state.state).toBe(OPTIMISER_PRESENTATION_STATE.NO_USEFUL_IMPROVEMENT);
    expect(state.statusLabel).toBe('No Improvement Found');
    expect(state.showApply).toBe(false);

    const evidence = state.evidence;
    expect(evidence).toBeTruthy();
    // Honest count: the stage funnel counters overlap, so the headline is the
    // number of confirmed candidates — never the sum of those counters.
    expect(evidence.candidatesEvaluated).toBe(17);
    expect(evidence.candidatesEvaluatedBasis).toBe('stage-confirmed-max');
    expect(evidence.resultsRetained).toBe(0);
    // The canonical current P20, not a defaulted 0.00 dB.
    expect(evidence.current.p20VariationDb).toBe(12.24);
    expect(evidence.current.p20Source).toBe('canonical');
    expect(evidence.leversTested.map((lever) => lever.lever)).toContain(OPTIMISER_LEVER.PLACEMENT);
    expect(evidence.leversTested.map((lever) => lever.lever)).toContain(OPTIMISER_LEVER.DELAY);
    expect(evidence.leversTested.map((lever) => lever.lever)).toContain(OPTIMISER_LEVER.GAIN);

    // Every family the optimiser can search is stated, with its best attempt,
    // in least-intrusive order: electronic levers before physical ones.
    const byFamily = Object.fromEntries(evidence.families.map((family) => [family.family, family]));
    expect(Object.keys(byFamily)).toEqual([
      'delay', 'gain', 'phase', 'polarity', 'placement', 'additional_positions', 'subwoofer_option', 'seat_movement', 'combined',
    ]);
    // A family that was never searched is stated, never hidden.
    expect(byFamily.subwoofer_option.status).toBe('not_tested');
    expect(byFamily.subwoofer_option.reason).toMatch(/model and quantity/);
    expect(byFamily.subwoofer_option.tested).toBe(false);
    expect(byFamily.placement.status).toBe('rejected');
    expect(byFamily.placement.bestAttempt.p20VariationDb).toBe(10.34);
    expect(byFamily.placement.bestAttempt.p20DeltaDb).toBe(-1.9);
    expect(byFamily.placement.reason).toBeTruthy();
    expect(byFamily.delay.bestAttempt.p20VariationDb).toBe(11.02);
    expect(byFamily.gain.bestAttempt.p20VariationDb).toBe(11.4);
    expect(byFamily.polarity.status).toBe('not_tested_separately');
    expect(byFamily.polarity.reason).toMatch(/polarity-only evaluation/);
    expect(byFamily.additional_positions.status).toBe('not_tested');
    expect(byFamily.additional_positions.reason).toBeTruthy();
    expect(byFamily.seat_movement.status).toBe('not_tested');
    expect(evidence.families.every((family) => family.applicable === false && family.accepted === false)).toBe(true);

    // Stage counters are reported as operations, never summed into a total.
    expect(evidence.stageOperations.length).toBeGreaterThan(0);
    expect(evidence.stageOperationsNote).toMatch(/never added together/);
    expect(evidence.bestAttempted.p20VariationDb).toBe(10.34);
    expect(evidence.bestAttempted.validationPassed).toBe(false);
    expect(evidence.bestAttempted.acceptedForApply).toBe(false);
    expect(evidence.rejectionReasons.length).toBeGreaterThan(0);
    expect(evidence.designUnchanged).toBe(true);
    expect(evidence.winnerCandidateId).toBe(null);
    expect(evidence.actionablePlanProduced).toBe(false);
  });

  it('shows the evidence but offers no Apply control in the card', () => {
    const block = read('components/room/bass/optimiserPlan/OptimiserRunEvidenceBlock.jsx');
    expect(block.includes('Best attempted')).toBe(true);
    expect(block.includes('cannot be applied')).toBe(true);
    expect(/onApply|applyHandler|<button/.test(block)).toBe(false);
  });
});

describe('TEST 3: incomplete or unsaved run', () => {
  it('resolves to Evaluation Could Not Complete with its own sentence and the one re-test control', () => {
    const unsaved = resolveOptimiserPresentationState({
      planView: planViewFor(null),
      actionable: { available: false },
      planPersisted: false,
    });
    expect(unsaved.state).toBe(OPTIMISER_PRESENTATION_STATE.EVALUATION_INCOMPLETE);
    // A result that cannot support a recommendation is RE-TEST NEEDED — never a
    // completed search and never a bare "could not complete".
    expect(unsaved.statusLabel).toBe('Re-test Needed');
    // The main panel states what to do and why, in the designer's words — never
    // the engine's own diagnosis and never a pointer to Engineer details as the
    // only guidance.
    expect(unsaved.message).toBe(OPTIMISER_RETEST_MESSAGE);
    expect(unsaved.nextAction).toBe(OPTIMISER_RETEST_DETAIL);
    expect(unsaved.actionLabel).toBe('Re-test Bass Optimisation');
    expect(unsaved.showApply).toBe(false);

    const unreadable = resolveOptimiserPresentationState({
      planView: resolveOptimiserPlanStatus({
        plan: { planVersion: 1, designFingerprint: FINGERPRINT, levers: {} },
        currentDesignFingerprint: FINGERPRINT,
      }),
      actionable: { available: false },
    });
    expect(unreadable.state).toBe(OPTIMISER_PRESENTATION_STATE.EVALUATION_INCOMPLETE);
    expect(unreadable.statusLabel).toBe('Re-test Needed');
    expect(unreadable.statusLabel).not.toBe('Recommendation available');
  });

  it('resolves an incomplete terminal run record to Evaluation incomplete with its evidence', () => {
    const record = buildOptimiserRunEvidence({
      selection: {
        winner: null,
        confirmedResults: [],
        currentResult: null,
        // The run did not complete every search it started.
        evaluationIncomplete: true,
        evaluationIssues: [{ stage: 'calibration', error: 'The delay search did not finish.' }],
      },
      diagnostics: { stages: [{ name: 'Placement', candidatesEvaluated: { confirmed: 3 } }] },
      identity: { projectId: 'p', versionId: 'v', designFingerprint: FINGERPRINT },
    });
    expect(record.terminalOutcome).toBe(OPTIMISER_TERMINAL_OUTCOME.EVALUATION_INCOMPLETE);
    expect(record.run.rejectionReasons.join(' ')).toMatch(/delay search did not finish/);

    const state = resolveOptimiserPresentationState({
      planView: resolveOptimiserPlanStatus({ plan: record, currentDesignFingerprint: FINGERPRINT }),
      actionable: { available: false },
    });
    expect(state.state).toBe(OPTIMISER_PRESENTATION_STATE.EVALUATION_INCOMPLETE);
    expect(state.evidence.candidatesEvaluated).toBe(3);
    expect(state.showApply).toBe(false);
  });
});

describe('TEST 3B: baseline failure and unavailable metrics', () => {
  it('keeps a baseline-validation failure as an incomplete run through refresh and reopen', () => {
    const record = buildOptimiserRunEvidence({
      selection: {
        winner: null,
        confirmedResults: [],
        currentResult: null,
        validationFailed: true,
        baselineValidation: {
          candidateId: 'current',
          valid: false,
          issues: ['P20 is required for every applicable seat'],
          message: 'Evaluation incomplete — the current baseline could not be validated.',
        },
      },
      diagnostics: {
        stages: [{
          name: 'Placement',
          candidatesEvaluated: { confirmed: 3 },
          bestScoreAfter: { p20VariationDb: 9.9, p19VariationDb: 4.2 },
          winningCandidate: { candidateId: 'position-1' },
        }],
      },
      identity: { projectId: 'marquee-home', versionId: 'v1', designFingerprint: FINGERPRINT },
    });

    expect(record.terminalOutcome).toBe(OPTIMISER_TERMINAL_OUTCOME.EVALUATION_INCOMPLETE);
    expect(record.run.baselineValidation.valid).toBe(false);
    expect(record.levers).toEqual({});
    expect(record.run.actionablePlanProduced).toBe(false);

    // Refresh / reopen: the same record is restored from the version's slot.
    const restored = JSON.parse(JSON.stringify(serializeOptimiserPlan(record)));
    const planView = resolveOptimiserPlanStatus({
      plan: restored,
      currentDesignFingerprint: FINGERPRINT,
      instances: [],
    });
    expect(planView.status).toBe(OPTIMISER_PLAN_STATUS.INCOMPLETE);

    const state = resolveOptimiserPresentationState({ planView, actionable: { available: true } });
    expect(state.state).toBe(OPTIMISER_PRESENTATION_STATE.EVALUATION_INCOMPLETE);
    // The bass result is the present blocker, so the panel is badged as a bass
    // update and its ONE action is the recalculation that lifts the block.
    expect(state.statusLabel).toBe('Bass Performance Needs Updating');
    // The panel says WHY — the baseline could not be validated — and gives the
    // one action that fixes it, both without opening Engineer details.
    expect(state.message).toMatch(/current bass result could not be validated/);
    expect(state.nextAction).toMatch(/Recalculate Bass Performance before running the optimiser\./);
    expect(state.actionLabel).toBe('Recalculate Bass Performance');
    // The run's own diagnosis is not lost: it travels with the evidence, which
    // Engineer details reads.
    expect(state.evidence.rejectionReasons.join(' ')).toMatch(/baseline could not be validated/);
    expect(state.showApply).toBe(false);
    expect(state.evidence.candidatesEvaluated).toBe(3);
    expect(state.evidence.families.find((family) => family.family === 'placement').bestAttempt.p20VariationDb).toBe(9.9);
    expect(state.evidence.designUnchanged).toBe(true);
  });

  it('never reports an unpublished P20 as 0.00 dB', () => {
    const record = buildOptimiserRunEvidence({
      selection: {
        winner: null,
        confirmedResults: [],
        // A seat exists at a level, but no variation was published for it.
        currentResult: { candidateId: 'current', perSeatP20: [{ seatId: 'seat-r1-c2', level: 'L1' }] },
      },
      diagnostics: { stages: [], currentResult: null },
      identity: { projectId: 'p', versionId: 'v', designFingerprint: FINGERPRINT },
    });

    expect(record.run.current.p20VariationDb).toBe(null);
    expect(record.run.bestAttempted).toBe(null);
    expect(record.run.candidatesEvaluated).toBe(0);

    // The card states it as unavailable rather than printing a measured-looking
    // 0.00, and every dB it prints comes from the whole-number policy.
    const block = read('components/room/bass/optimiserPlan/OptimiserRunEvidenceBlock.jsx');
    expect(block).toMatch(/Not published for this design/);
    expect(block).toMatch(/deviationText\(current\?\.p20VariationDb\)/);
    expect(block).toMatch(/deviationText\(best\?\.p20VariationDb\)/);
    expect(block).not.toMatch(/toFixed/);
  });
});

describe('TEST 4: current evaluated lever', () => {
  it('resolves to Optimisation plan available with a usable Apply action and completed-run evidence', () => {
    const plan = planWithEvaluatedDelay();
    plan.run = {
      canonicalJobsRun: 22,
      candidatesEvaluated: 17,
      current: { p20VariationDb: 12.24 },
      bestAttempted: { p20VariationDb: 9.8 },
    };
    const planView = planViewFor(plan);
    const state = resolveOptimiserPresentationState({ planView, actionable: { available: false } });

    expect(planView.status).toBe(OPTIMISER_PLAN_STATUS.CURRENT);
    expect(hasApplicableEvaluatedLever(planView)).toBe(true);
    expect(state.state).toBe(OPTIMISER_PRESENTATION_STATE.PLAN_AVAILABLE);
    expect(state.statusLabel).toBe('Optimisation plan available');
    expect(state.showApply).toBe(true);
    expect(state.showPlan).toBe(true);
    expect(state.evidence).toBe(planView.run);
    expect(state.evidence.canonicalJobsRun).toBe(22);

    const lever = planView.levers[0];
    expect(lever.key).toBe(OPTIMISER_LEVER.DELAY);
    expect(lever.evaluated).toBe(true);
    expect(lever.changes[0].fromMs).toBe(0);
    expect(lever.changes[0].toMs).toBe(4.5);
    expect(lever.reason).toBeTruthy();
    expect(lever.effect.p20DeltaDb).toBe(-2.44);
  });

  it('persists the honest run count with a winning plan through refresh and reopen', () => {
    const run = buildActionableOptimiserRunSummary({
      selection: {
        winner: { candidateId: 'placement-winner-1' },
        canonicalJobsRun: 22,
        confirmedResults: [{ candidateId: 'placement-winner-1' }],
      },
      diagnostics: { stages: [{ name: 'Placement', candidatesEvaluated: { confirmed: 1 } }] },
    });
    const saved = serializeOptimiserPlan({ ...planWithEvaluatedDelay(), run });
    const restored = JSON.parse(JSON.stringify(saved));
    const planView = resolveOptimiserPlanStatus({
      plan: restored,
      currentDesignFingerprint: FINGERPRINT,
      instances: PLAN_INSTANCES,
    });
    const state = resolveOptimiserPresentationState({ planView });

    expect(run.actionablePlanProduced).toBe(true);
    expect(run.canonicalJobsRun).toBe(22);
    expect(run.winnerCandidateId).toBe('placement-winner-1');
    expect(state.state).toBe(OPTIMISER_PRESENTATION_STATE.PLAN_AVAILABLE);
    expect(state.evidence.canonicalJobsRun).toBe(22);
  });

  it('uses compact winner wording instead of no-improvement wording', () => {
    const block = read('components/room/bass/optimiserPlan/OptimiserRunEvidenceBlock.jsx');
    expect(block).toContain('This recommendation was confirmed from that search.');
    expect(block).toContain('No change has been applied.');
    expect(block).toMatch(/if \(evidence\.actionablePlanProduced === true\)/);
  });
});

describe('TEST 5: combined-only lever', () => {
  it('displays the combined evidence without an individual Apply action', () => {
    const plan = planWithEvaluatedDelay();
    plan.levers[OPTIMISER_LEVER.POLARITY] = {
      lever: OPTIMISER_LEVER.POLARITY,
      evidenceStatus: OPTIMISER_LEVER_EVIDENCE.COMBINED_ONLY,
      evaluated: false,
      notEvaluated: true,
      notEvaluatedReason: 'No polarity-only evaluation exists — the polarity value comes from the combined candidate.',
      sourceCandidateId: 'combined-1',
      changes: [{ lever: OPTIMISER_LEVER.POLARITY, subId: 'sub-rear-right', from: 1, to: -1, fromLabel: 'Normal', toLabel: 'Inverted' }],
      effect: null,
      reason: null,
      tradeOff: null,
    };
    const planView = planViewFor(plan);

    const polarity = planView.levers.find((lever) => lever.key === OPTIMISER_LEVER.POLARITY);
    expect(polarity.evaluated).toBe(false);
    expect(polarity.notEvaluated).toBe(true);
    expect(polarity.effect).toBe(null);
    expect(polarity.canApply).toBe(false);
    // The combined value is visible, but it is never claimed as independently validated.
    expect(polarity.evidenceLabel).toBe('Combined candidate only — no individual evaluation');
    expect(polarity.stateLabel).not.toBe('Applied');
  });
});

describe('TEST 6: stale plan', () => {
  it('resolves to Re-test Needed with Apply disabled', () => {
    const planView = resolveOptimiserPlanStatus({
      plan: planWithEvaluatedDelay(),
      currentDesignFingerprint: 'a-different-design-fingerprint',
      instances: PLAN_INSTANCES,
    });
    const state = resolveOptimiserPresentationState({ planView, actionable: { available: true } });

    expect(planView.status).toBe(OPTIMISER_PLAN_STATUS.STALE);
    expect(state.state).toBe(OPTIMISER_PRESENTATION_STATE.STALE);
    expect(state.statusLabel).toBe('Re-test Needed');
    expect(state.showApply).toBe(false);
    expect(state.actionLabel).toBe('Re-test Bass Optimisation');
  });

  it('reads the plan without ever writing the design', () => {
    const resolver = read('components/room/bass/optimiserPlan/resolveOptimiserPlanStatus.js');
    const presentation = read('components/room/bass/optimiserPlan/resolveOptimiserPresentationState.js');
    for (const source of [resolver, presentation]) {
      expect(/commitInstances|commitSeating|update\(|bulkUpdate|applyCalibrationTuning|setOptimiserPlanAuthority/.test(source)).toBe(false);
    }
  });
});

describe('TEST 7: persistence', () => {
  it('keeps the terminal run evidence through a save/restore round trip', () => {
    const record = buildOptimiserRunEvidence(MARQUEE_RUN);
    const serialised = serializeOptimiserPlan(record);
    expect(serialised.terminalOutcome).toBe(OPTIMISER_TERMINAL_OUTCOME.NO_USEFUL_IMPROVEMENT);
    expect(serialised.run.bestAttempted.p20VariationDb).toBe(10.34);
    expect(serialised.run.designUnchanged).toBe(true);

    // Refresh and reopen both read the same restored record.
    const restored = JSON.parse(JSON.stringify(serialised));
    const planView = resolveOptimiserPlanStatus({
      plan: restored,
      currentDesignFingerprint: FINGERPRINT,
      instances: [],
    });
    expect(planView.status).toBe(OPTIMISER_PLAN_STATUS.NO_USEFUL_IMPROVEMENT);
    expect(planView.run.candidatesEvaluated).toBe(17);

    const state = resolveOptimiserPresentationState({ planView, actionable: { available: false } });
    expect(state.state).toBe(OPTIMISER_PRESENTATION_STATE.NO_USEFUL_IMPROVEMENT);
    expect(state.showApply).toBe(false);

    // The actionable path round-trips too.
    const planRoundTrip = resolveOptimiserPlanStatus({
      plan: serializeOptimiserPlan(planWithEvaluatedDelay()),
      currentDesignFingerprint: FINGERPRINT,
      instances: PLAN_INSTANCES,
    });
    expect(planRoundTrip.status).toBe(OPTIMISER_PLAN_STATUS.CURRENT);
    expect(resolveOptimiserPresentationState({ planView: planRoundTrip }).state)
      .toBe(OPTIMISER_PRESENTATION_STATE.PLAN_AVAILABLE);
  });

  it('states the outcome from the saved record instead of a default empty state', () => {
    const hook = read('components/room/bass/optimiseWorkflow/useRunOptimisationPlan.js');
    // Both save sites go through the one gated authority, which returns either
    // the actionable plan or the terminal run evidence.
    expect(hook.includes('buildOptimiserResultForSave')).toBe(true);
    expect(hook).toMatch(/actionablePlan: persistedPlan/);
    expect(hook).toMatch(/persistedPlan \|\| runEvidence/);
    const workflow = read('components/room/bass/optimiseWorkflow/OptimiseAndCalculate.jsx');
    expect(workflow.includes('buildOptimiserResultForSave')).toBe(true);
    expect(workflow).toMatch(/const evidence = persistedPlan \|\| runEvidence/);
    expect(workflow).toMatch(/saveTracedRecord\(willApply \? record : completed\)/);
    expect(read('components/room/bass/optimiserPlan/optimiserPlanPersistence.js')).toMatch(/terminalOutcome: plan\.terminalOutcome/);
  });
});

describe('TEST 8: no mutation during evaluation', () => {
  it('runs the optimiser without touching placement, delay, polarity or gain', () => {
    const hook = read('components/room/bass/optimiseWorkflow/useRunOptimisationPlan.js');
    for (const mutator of ['commitInstances', 'commitSeating', 'applyCalibrationTuning', 'buildOptimisedInstances', 'applyCalibration']) {
      expect(hook.includes(mutator)).toBe(false);
    }
    // The only writes are the run's own plan-authority writes: the saved plan at
    // the terminal boundary, the terminal authority carrying the save and
    // user-terminal milestones, and ONE further write after the secondary
    // recommendation publication recording what it did. Nothing else is written,
    // and nothing here writes the design.
    expect((hook.match(/^\s+setOptimiserPlanAuthority\(/gm) || []).length).toBe(3);
    expect((hook.match(/await publishOptimiserRecommendation\(/g) || []).length).toBe(1);
    expect(hook.includes('buildLeverApplyInstances')).toBe(false);
  });

  it('applies a lever only through the explicit Apply handler', () => {
    const card = read('components/room/bass/optimiseWorkflow/AdiRecommendation.jsx');
    expect(card).toMatch(/commitLeverChange/);
    expect(card).toMatch(/handleApplyLever/);
    const planStatus = read('components/room/bass/optimiserPlan/OptimisationPlanStatus.jsx');
    expect(planStatus).toMatch(/onClick=\{\(\) => onApplyLever\(lever\)\}/);
    expect(planStatus).toMatch(/onClick=\{\(\) => onUndoLever\(lever\)\}/);
  });
});

describe('TEST 9: the card receives the run evidence', () => {
  // Every field the evidence block renders, asserted on the payload the CARD is
  // handed (presentation.evidence) rather than on the saved record — the handoff
  // is what these tests exist to protect.
  const BLOCK_FIELDS = [
    'candidatesEvaluated',
    'resultsRetained',
    'outcome',
    'completedAt',
    'baselineValidation',
    'current',
    'bestAttempted',
    'families',
    'stageOperations',
    'stageOperationsNote',
    'rejectionReasons',
    'designUnchanged',
  ];

  it('hands the resolved presentation the complete evidence payload', () => {
    const state = resolveOptimiserPresentationState({
      planView: marqueePlanView(),
      actionable: { available: false },
    });
    const evidence = state.evidence;

    expect(evidence).not.toBeNull();
    for (const field of BLOCK_FIELDS) {
      expect(evidence[field], `presentation.evidence.${field} must reach the card`).not.toBeUndefined();
    }

    // Family evidence: what was tested, the best attempt, and why not — in
    // least-intrusive order.
    expect(evidence.families.map((family) => family.family)).toEqual([
      'delay', 'gain', 'phase', 'polarity', 'placement', 'additional_positions', 'subwoofer_option', 'seat_movement', 'combined',
    ]);
    const delay = evidence.families.find((family) => family.family === 'delay');
    expect(delay.label).toBe('Delay');
    expect(delay.statusLabel).toBe('Tested — best attempt rejected');
    expect(delay.candidatesEvaluated).toBe(4);
    expect(delay.bestAttempt.p20VariationDb).toBe(11.02);
    expect(delay.bestAttempt.p20DeltaDb).toBe(-1.22);
    expect(delay.reason).toBe('Evaluated, but no candidate from this family was confirmed as a winner.');
    expect(delay.applicable).toBe(false);

    // Polarity states its own case instead of disappearing.
    const polarity = evidence.families.find((family) => family.family === 'polarity');
    expect(polarity.statusLabel).toBe('No standalone search — evaluated inside the combined candidate');
    expect(polarity.reason).toContain('combined');

    // Honest counts: confirmed candidates, not the sum of overlapping counters.
    expect(evidence.canonicalJobsRun).toBe(22);
    expect(evidence.candidatesEvaluated).toBe(17);
    expect(evidence.current.p20VariationDb).toBe(12.24);
    expect(evidence.bestAttempted.p20VariationDb).toBe(10.34);

    // Why no winner, at run level and per family.
    expect(evidence.rejectionReasons.length).toBeGreaterThan(0);
    expect(evidence.designUnchanged).toBe(true);
    expect(state.showApply).toBe(false);
  });

  it('reaches the card through the journey and the terminal branches', () => {
    // The card is read as ONE unit: the journey composes the disclosure's
    // evidence groups from AdiJourneyEngineerDetailsSections in place.
    const journey = read('components/room/bass/optimiserPlan/AdiOptimisationJourney.jsx')
      + read('components/room/bass/optimiserPlan/AdiJourneyEngineerDetailsSections.jsx');
    expect(journey).toMatch(/presentation\?\.evidence/);
    expect(journey).toMatch(/<OptimiserRunEvidenceBlock evidence=\{runEvidence\} seatCount=\{seatCount\} instances=\{instances\} \/>/);

    const card = read('components/room/bass/optimiseWorkflow/AdiRecommendation.jsx');
    // ONE card: the resolved presentation — including its evidence payload — is
    // handed to the journey card, which renders what the run evaluated inside
    // Engineer details. No terminal branch renders a second surface, so a
    // no-winner outcome can never hide the evidence behind another panel.
    expect((card.match(/presentation=\{optimiserPresentation\}/g) || []).length).toBe(1);
    expect(card).toMatch(/<AdiOptimisationJourney/);
    expect(card).not.toContain('OptimiserRunEvidenceBlock');
    expect(card).toMatch(/const optimiserPresentation = resolveOptimiserPresentationState\(\{/);
    expect(card).toMatch(/planView: optimiserPlanView/);
  });

  it('offers nothing to apply from the evidence', () => {
    const block = read('components/room/bass/optimiserPlan/OptimiserRunEvidenceBlock.jsx');
    for (const applyHook of ['onApplyLever', 'onUndoLever', 'commitInstances', 'canApply', '<button']) {
      expect(block.includes(applyHook), `${applyHook} must not exist in the evidence block`).toBe(false);
    }
    expect(block).toMatch(/cannot be applied/);
  });

  it('labels each family counter for what it counts', () => {
    const block = read('components/room/bass/optimiserPlan/OptimiserRunEvidenceBlock.jsx');
    // Polarity's number is proxy searches, never presented as confirmed candidates.
    expect(block).toMatch(/\[OPTIMISER_RUN_FAMILY\.POLARITY\]: "proxy searches"/);
    expect(block).toMatch(/\{familyCountUnit\(family\.family\)\}/);
  });

  it('does not offer Apply for a sub-1 dB change', () => {
    const baseline = { p20Level: 'L1', p19Level: 'L4' };
    const small = resolveLeverVerdict({ effect: { p20DeltaDb: -0.6, p19DeltaDb: 0 }, baseline });
    expect(small.verdict).toBe('no_improvement');
    expect(small.applyAllowed).toBe(false);

    const useful = resolveLeverVerdict({ effect: { p20DeltaDb: -1, p19DeltaDb: 0 }, baseline });
    expect(useful.verdict).toBe('recommended');
    expect(useful.applyAllowed).toBe(true);

    const worse = resolveLeverVerdict({ effect: { p20DeltaDb: 1, p19DeltaDb: 0 }, baseline });
    expect(worse.verdict).toBe('rejected');
    expect(worse.applyAllowed).toBe(false);
  });

  it('renders the saved baseline to candidate result without adding the delta twice', () => {
    const status = read('components/room/bass/optimiserPlan/OptimisationPlanStatus.jsx');
    expect(status).toMatch(/deviationText\(baseline\?\.p20VariationDb\)/);
    expect(status).toMatch(/deviationText\(effect\.p20VariationDb\)/);
    expect(status).not.toMatch(/effect\.p20VariationDb \+ effect\.p20DeltaDb/);
    expect(status).toMatch(/<EffectBlock lever=\{lever\} baseline=\{view\.baseline\} \/>/);
  });

  it('keeps engineering evidence collapsed by default', () => {
    const block = read('components/room/bass/optimiserPlan/OptimiserRunEvidenceBlock.jsx');
    expect(block).toMatch(/<summary[^>]*>Engineer details<\/summary>/);
    expect(block).toContain('No safe improvement was confirmed for this design.');
  });

  it('keeps plan engineering detail out of the default result view', () => {
    const status = read('components/room/bass/optimiserPlan/OptimisationPlanStatus.jsx');
    expect(status).toContain('Current design details');
    expect(status).toContain('Combined candidate details');
    expect(status).toContain('Other options tested');
    expect(status).not.toMatch(/\{lever\.sourceCandidateId \? ` · \$\{lever\.sourceCandidateId\}`/);
  });
});
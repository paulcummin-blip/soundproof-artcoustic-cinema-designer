import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS as physicsOptions } from '@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot';
import { evaluateCandidate, prepareStage1Context } from '@/components/room/bass/stage1/stage1CandidateEvaluation';
import { buildStage1Option } from '@/components/room/bass/bda/stage1RecommendationSelection';
import { bestAcousticLayoutKeys } from '@/components/room/bass/bda/stage1LayoutCardCopy';
import { prepareGuide } from '@/components/room/bass/seatingGuide/guideField';
import { cancellationInBand, CANCELLATION_BANDS } from '@/components/room/bass/bda/stage1PrimaryNullMarkers';
import { selectPreliminaryPlacement } from '@/components/room/bass/bda/stage1CancellationJudgement';
import { tuningFromElectronic } from '@/components/room/bass/stage1/stage1ElectronicCarryForward';

const roomDims = { widthM: 5, lengthM: 6.2, heightM: 2.5 };
const rspPosition = { x: 2.5, y: 3.23, z: 1.2 };
const row = (xs, y, z, r) => xs.map((x, i) => ({ id: `R${r}S${i + 1}`, x, y, z,
  priority: i === 1 || (r === 2 && i === 2) ? 'primary' : 'secondary' }));
const front = row([1.9, 2.5, 3.1], 3.23, 1.2, 1);
const rear = row([1.6, 2.2, 2.8, 3.4], 5.03, 1.6, 2);
const pair = (x, yNorm) => [x, 1 - x].map(xNorm => ({ xNorm, yNorm }));
const focus = e => cancellationInBand(e, CANCELLATION_BANDS.focus);

function replay(seatingPositions) {
  const input = { roomDims, rspPosition, seatingPositions, physicsOptions };
  const context = prepareStage1Context(input);
  return [[2, pair(.25, 0)], [4, [...pair(1/3, 0), ...pair(.25, 1)]]].map(([quantity, sources]) => {
    const candidate = { id: `fixed-${quantity}`, familyId: quantity === 2 ? 'C_FRONT_PAIR' : 'RP22_C', sources };
    assert.ok(context.installation.accept(candidate));
    const options = { pointsPerOctave: 32, returnResponseEvidence: true, electronic: true };
    const f = evaluateCandidate(candidate, context, options);
    const reread = evaluateCandidate(f, context, { pointsPerOctave: 32, savedPreliminaryEvidence: true });
    assert.deepEqual(reread, f.preliminaryAcoustics, 'retained neutral evidence can be recovered without tuning again');
    const status = f.qualification.status === 'qualifies' ? 'recommended' : 'not_recommended';
    const o = buildStage1Option(f, quantity, 'practical', context.fingerprint, input, { recommendationStatus: status });
    const subsForSimulation = sources.map((s, i) => ({ id: `${i}`, ...context.installation.centre(s),
      tuning: { gainDb: 0, delayMs: 0, polarity: 1, phaseControlDeg: 0 } }));
    const guide = prepareGuide({ roomDims, physicsOptions, subsForSimulation })(seatingPositions);
    assert.deepEqual(guide.map(p => p.focus >= 9), seatingPositions.map(s => f.preliminaryAcoustics.occupied.some(e => e.seatId === s.id && focus(e))));
    return { f, o };
  });
}

test('fixed tiered replay: stronger occupied-seat foundation wins despite the old RSP loss', () => {
  const [{ f: two, o: a }, { f: four, o: b }] = replay([...front, ...rear]);
  assert.ok(two.qualification.p19.deviationDb - four.qualification.p19.deviationDb > 1);
  assert.equal(two.preliminaryAcoustics.occupied.filter(focus).length, 0);
  const events = four.preliminaryAcoustics.primary.filter(focus).filter(e => e.seatId);
  assert.deepEqual(events.map(e => e.seatId), ['R2S2', 'R2S3']);
  assert.ok(events.every(e => Math.abs(e.centreHz - 47.28) < .02 && e.depthDb > 18.9 && e.widthHz > 17));
  assert.equal(four.electronic.applied, false);
  assert.equal(selectPreliminaryPlacement(four, [four, two]), two);
  assert.deepEqual(bestAcousticLayoutKeys([a, b]), [a.evidenceKey]);
});

test('single-row replay: the RSP qualification remains visible while the seat safeguards decide the order', () => {
  const [{ o: two }, { o: four }] = replay(front);
  assert.equal(two.recommendation.status, 'not_recommended');
  assert.equal(four.recommendation.status, 'recommended');
  assert.ok(four.recommendation.evidence.p20.secondary.worstDb - two.recommendation.evidence.p20.secondary.worstDb > 2);
  assert.deepEqual(bestAcousticLayoutKeys([two, four]), [two.evidenceKey]);
});

test('P19-only qualification failure is disclosed but is not a placement veto', () => {
  const event = { centreHz: 47, startHz: 37, endHz: 51, depthDb: 13, widthHz: 14, scope: 'seat' };
  const metrics = { p20: { primary: { worstDb: 2 }, secondary: { worstDb: 3 } }, responseQuality: { primary: { worstDb: 5 } } };
  const a = { qualification: { ...metrics, status: 'qualifies', p19: { deviationDb: 4 }, failures: [] }, primaryCancellations: [event] };
  const b = { qualification: { ...metrics, status: 'does_not_qualify', p19: { deviationDb: 7 }, failures: [{ group: 'rsp', parameter: 'P19' }] }, primaryCancellations: [] };
  assert.equal(selectPreliminaryPlacement(a, [a, b]), b);
  assert.equal(b.qualification.status, 'does_not_qualify');
});

test('Test Cinema A: demonstrated tuning improves measured response without assuming every cancellation was resolved', () => {
  const roomDims = { widthM: 5, lengthM: 6, heightM: 2.4, screenWidthM: 2.794 };
  const seatingPositions = row([1.26, 1.88, 2.5, 3.12, 3.74], 2.85, 1.2, 1)
    .map((s, i) => ({ ...s, priority: i > 0 && i < 4 ? 'primary' : 'secondary' }));
  const context = prepareStage1Context({ roomDims, rspPosition: { x: 2.5, y: 2.821, z: 1.2 }, seatingPositions, physicsOptions });
  const candidate = { id: 'qa-a-four', familyId: 'RP22_C', sources: [...pair(.25, 0), ...pair(.25, 1)] };
  const options = { pointsPerOctave: 32, returnResponseEvidence: true };
  const neutral = evaluateCandidate(candidate, context, options);
  const tuned = evaluateCandidate(candidate, context, { ...options, electronic: true });
  assert.equal(tuned.electronic.localOutput.passed, true);
  assert.ok(tuned.qualification.responseQuality.primary.worstDb < neutral.qualification.responseQuality.primary.worstDb);
  assert.ok(tuned.preliminaryAcoustics.primary.some(e => e.seatId) && tuned.electronic.retention.lowBandDb > -3);
  const input = { roomDims, seatingPositions };
  const two = evaluateCandidate({ id: 'qa-a-two', familyId: 'C_FRONT_PAIR', sources: pair(.23, 0) }, context, options);
  const cards = [[two, 2], [tuned, 4]].map(([f, quantity]) => buildStage1Option(f, quantity, 'practical', context.fingerprint, input, { recommendationStatus: 'recommended' }));
  assert.deepEqual(bestAcousticLayoutKeys(cards), [cards[1].evidenceKey]);
  const restored = evaluateCandidate(tuned, context, { pointsPerOctave: 32, savedPreliminaryEvidence: true });
  const settings = tuningFromElectronic(tuned.electronic, 4);
  const subsForSimulation = candidate.sources.map((s, i) => ({ id: `${i}`, ...context.installation.centre(s), tuning: settings[i] }));
  const guide = prepareGuide({ roomDims, physicsOptions, subsForSimulation })(seatingPositions);
  const deepest = (method, seatId) => Math.max(0, ...method.occupied.filter(e => e.seatId === seatId).map(e => e.depthDb));
  seatingPositions.forEach((seat, i) => {
    const depth = deepest(tuned.preliminaryAcoustics, seat.id);
    assert.ok(Math.abs(deepest(restored, seat.id) - depth) < 1e-8);
    assert.ok(Math.abs(guide[i].standard - (depth ? Math.min(30, depth + 3) : 0)) < 1e-8);
  });
});
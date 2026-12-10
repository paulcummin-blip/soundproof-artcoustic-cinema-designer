// ADI Stage C — predictive alternative preparation, movement policy and bounded storage.
// Run: node --import <alias-loader-register> --test test/adi-stage-c-predictive.test.mjs
// The worker/engine path is replaced by a stub job runner: these tests assert ordering,
// reuse, promotion, cancellation, duplicate prevention, movement handling and memory bounds.
import test from 'node:test';
import assert from 'node:assert/strict';

import { AlternativeProductScheduler } from '../src/components/room/bass/adiPredictive/alternativeProductScheduler.js';
import { selectAlternativeModels, buildAlternativePlan, promoteAlternativeJob } from '../src/components/room/bass/adiPredictive/alternativeProductPlan.js';
import {
  buildAlternativeDesignContext, listSubwooferCandidates, positionlessIdentity,
} from '../src/components/room/bass/adiPredictive/alternativeDesignContext.js';
import {
  setAlternativeResult, getAlternativeResult, hasAlternativeResult, clearAlternativeResults, alternativeCacheSize,
  listAlternativeSummaries, ALTERNATIVE_CACHE_MAX_ENTRIES, ALTERNATIVE_CACHE_MAX_PER_MODEL,
} from '../src/components/room/bass/adiPredictive/alternativeResultCache.js';
import {
  classifyMovement, MOVEMENT_TIERS, snapshotGeometry, shouldRetainBackgroundQueue,
} from '../src/components/room/bass/adiPredictive/movementTolerance.js';
import { buildP14TargetCombinations, computeBaseDesignFingerprint } from '../src/components/room/bass/p14TargetDefinitions.js';

const allTargets = buildP14TargetCombinations();
const foreground = allTargets[0].key;
const P = 'proj-1';
const V = 'ver-1';

function liveDesign({ shiftMm = 0, model = 'SUB2-12', seatShiftMm = 0, roomHeightM = 2.4 } = {}) {
  const dy = shiftMm / 1000;
  const sources = [
    { id: 'sub-a', modelKey: model, x: 2.0, y: 6.1725 + dy, z: 0.1 + 0.25, subwooferAmplifierPowerW: 1000, tuning: { gainDb: 0, delayMs: 7.977, polarity: 0 } },
    { id: 'sub-b', modelKey: model, x: 2.0, y: 0.1275, z: 0.1 + 0.25, subwooferAmplifierPowerW: 1000, tuning: { gainDb: 0, delayMs: 0, polarity: 0 } },
  ];
  const seatingPositions = [
    { id: 's1', x: 1.0, y: 3.5 + seatShiftMm / 1000, z: 1.2 }, { id: 's2', x: 2.0, y: 3.5, z: 1.2 }, { id: 's3', x: 3.0, y: 3.5, z: 1.2 },
  ];
  const rspPosition = { id: 'rsp', x: 2.0, y: 3.5, z: 1.2 };
  const roomDims = { widthM: 4.0, lengthM: 6.3, heightM: roomHeightM };
  const fingerprintInputs = { roomDims, sources, rspPosition, seatingPositions, surfaceAbsorption: {}, splConfig: {}, optimisationTransitionHz: 80 };
  const subItems = sources.map((s) => ({ id: s.id, bottomHeightM: 0.1, orientation: 'vertical' }));
  return {
    sources, fingerprintInputs, payload: {}, rspRawCurve: [{ frequency: 20, spl: 90 }], perSeatRawCurves: [], primarySeatIds: ['s1'],
    splConfig: {}, optimisationTransitionHz: 80, physics: {}, qStrategy: 'x', roomDims, seatingPositions, rspPosition, subItems,
  };
}
const baselineOf = (live) => computeBaseDesignFingerprint(live.fingerprintInputs);

function okJob() {
  return { status: 'ok', contract: { job: { resultFingerprint: 'fp' } }, limited: false, timings: { contractMs: 3, totalMs: 9 } };
}
function newScheduler(runJob) {
  const scheduler = new AlternativeProductScheduler({ runJob });
  return scheduler;
}
function schedule(scheduler, live, extra = {}) {
  return scheduler.schedule({
    projectId: P, versionId: V, baseDesignFingerprint: baselineOf(live), foregroundTargetKey: foreground, allTargets, live, ...extra,
  });
}
const drain = async (scheduler) => { for (let i = 0; i < 40 && scheduler.queue.length; i += 1) await scheduler.runNext(); };

test.beforeEach(() => clearAlternativeResults());

test('SUB2-12 selected: SUB3-12 and SUB4-12 are the alternatives, selected objective first', () => {
  const models = selectAlternativeModels({ currentModelKeys: ['sub2-12'], candidates: listSubwooferCandidates() });
  assert.deepEqual(models, ['SUB3-12', 'SUB4-12']);
  const plan = buildAlternativePlan({ alternativeModelKeys: models, foregroundTargetKey: foreground, allTargets });
  assert.deepEqual(plan.slice(0, 2).map((j) => [j.modelKey, j.targetKey, j.phase]), [['SUB3-12', foreground, 3], ['SUB4-12', foreground, 3]]);
  assert.ok(plan.slice(2).every((j) => j.phase === 4 && j.targetKey !== foreground));
  assert.equal(plan.length, 2 + 2 * 2);
  assert.deepEqual(selectAlternativeModels({ currentModelKeys: ['sub2-12', 'sub3-12'], candidates: listSubwooferCandidates() }), []);
});

test('an unavailable requested result is promoted ahead of the queue', () => {
  const plan = buildAlternativePlan({ alternativeModelKeys: ['SUB3-12', 'SUB4-12'], foregroundTargetKey: foreground, allTargets });
  const last = plan[plan.length - 1];
  const promoted = promoteAlternativeJob(plan, { modelKey: last.modelKey, targetKey: last.targetKey });
  assert.equal(promoted[0].id, last.id);
  assert.equal(promoted.length, plan.length);
});

test('the alternative design identity differs by model only, with cabinet height derived', () => {
  const live = liveDesign();
  const sub3 = buildAlternativeDesignContext(live, 'SUB3-12');
  const sub4 = buildAlternativeDesignContext(live, 'SUB4-12');
  assert.ok(sub3 && sub4);
  assert.notEqual(sub3.baseDesignFingerprint, baselineOf(live));
  assert.notEqual(sub3.baseDesignFingerprint, sub4.baseDesignFingerprint);
  assert.ok(Math.abs(sub3.altSources[0].z - (0.1 + 0.6 / 2)) < 1e-9); // bottom + cabinet height / 2
  assert.ok(Math.abs(sub4.altSources[0].z - (0.1 + 1.7 / 2)) < 1e-9);
  assert.equal(sub3.altSources[0].x, live.sources[0].x);
  assert.equal(sub3.altSources[0].y, live.sources[0].y);
  // A cabinet that does not fit under the ceiling is never prepared.
  assert.equal(buildAlternativeDesignContext(liveDesign({ roomHeightM: 1.6 }), 'SUB4-12'), null);
});

test('positionless identity ignores movement and nothing else', () => {
  const a = positionlessIdentity(liveDesign().fingerprintInputs);
  assert.equal(a, positionlessIdentity(liveDesign({ shiftMm: 40, seatShiftMm: 25 }).fingerprintInputs));
  assert.notEqual(a, positionlessIdentity(liveDesign({ model: 'SUB3-12' }).fingerprintInputs));
  assert.notEqual(a, positionlessIdentity(liveDesign({ roomHeightM: 2.6 }).fingerprintInputs));
});

test('movement is measured cumulatively from the last completed geometry, at 1 mm resolution', () => {
  const geo = (mm) => snapshotGeometry({ sources: [{ id: 'a', x: 1, y: 1 + mm / 1000, z: 0 }], seatingPositions: [{ id: 's', x: 2, y: 2, z: 1.2 }], rspPosition: { id: 'r', x: 2, y: 2, z: 1.2 } });
  const tier = (mm) => classifyMovement(geo(0), geo(mm)).tier;
  assert.equal(tier(0.4), MOVEMENT_TIERS.EXACT);
  assert.equal(tier(1), MOVEMENT_TIERS.APPROXIMATE);
  assert.equal(tier(10), MOVEMENT_TIERS.APPROXIMATE);
  assert.equal(tier(11), MOVEMENT_TIERS.PARTIAL);
  assert.equal(tier(100), MOVEMENT_TIERS.PARTIAL);
  assert.equal(tier(101), MOVEMENT_TIERS.SUPERSEDED);
  // Two 6 mm nudges are 12 mm from the anchor, not two small movements.
  assert.equal(classifyMovement(geo(0), geo(12)).tier, MOVEMENT_TIERS.PARTIAL);
  assert.equal(classifyMovement(geo(0), geo(6)).tier, MOVEMENT_TIERS.APPROXIMATE);
  assert.equal(classifyMovement(geo(0), geo(0), { sameIdentity: false }).tier, MOVEMENT_TIERS.SUPERSEDED);
  assert.equal(shouldRetainBackgroundQueue(classifyMovement(geo(0), geo(6))), true);
  assert.equal(shouldRetainBackgroundQueue(classifyMovement(geo(0), geo(30))), false);
});

test('the alternative cache is bounded, per model and in total, and releases on clear', () => {
  const put = (i, model) => setAlternativeResult({
    projectId: P, versionId: V, baseDesignFingerprint: `b${i}`, targetKey: `t${i}`, modelKey: model, contract: { arrays: new Array(10).fill(i) },
  });
  for (let i = 0; i < 12; i += 1) put(i, 'SUB3-12');
  assert.ok(alternativeCacheSize() <= ALTERNATIVE_CACHE_MAX_PER_MODEL);
  for (let i = 20; i < 40; i += 1) put(i, i % 2 ? 'SUB3-12' : 'SUB4-12');
  assert.ok(alternativeCacheSize() <= ALTERNATIVE_CACHE_MAX_ENTRIES);
  assert.ok(listAlternativeSummaries(P, V).every((entry) => !('contract' in entry)));
  clearAlternativeResults(P, V);
  assert.equal(alternativeCacheSize(), 0);
});

test('alternatives are prepared once each, in priority order, with measured counts only', async () => {
  const order = [];
  const scheduler = newScheduler(async ({ alternative, target }) => { order.push([String(alternative.modelKey).toUpperCase(), target.key]); return okJob(); });
  const live = liveDesign();
  assert.equal(schedule(scheduler, live), 6);
  await drain(scheduler);
  assert.equal(scheduler.stats.completed, 6);
  assert.equal(scheduler.stats.duplicateCompletions, 0);
  assert.equal(new Set(order.map((o) => o.join('|'))).size, 6, 'no result is calculated twice');
  assert.deepEqual(order.slice(0, 2), [['SUB3-12', foreground], ['SUB4-12', foreground]]);
  assert.ok(alternativeCacheSize() <= ALTERNATIVE_CACHE_MAX_ENTRIES);
  // Reuse: the prepared result is found for the exact design the selected alternative would have.
  const context = buildAlternativeDesignContext(live, 'SUB3-12');
  assert.ok(hasAlternativeResult(P, V, context.baseDesignFingerprint, foreground));
  assert.ok(getAlternativeResult(P, V, context.baseDesignFingerprint, foreground).contract);
  // Scheduling the identical design again adds no work and starts no calculation.
  await scheduler.runNext();
  assert.equal(schedule(scheduler, live), 0);
  assert.equal(scheduler.stats.completed, 6);
  scheduler.dispose();
});

test('a requested result jumps the queue', async () => {
  const order = [];
  const scheduler = newScheduler(async ({ alternative, target }) => { order.push([String(alternative.modelKey).toUpperCase(), target.key]); return okJob(); });
  schedule(scheduler, liveDesign());
  const wanted = scheduler.queue[scheduler.queue.length - 1];
  scheduler.promote({ modelKey: wanted.modelKey, targetKey: wanted.targetKey });
  scheduler.clearTimers();
  await scheduler.runNext();
  assert.deepEqual(order[0], [wanted.modelKey, wanted.targetKey]);
  scheduler.dispose();
});

test('changing the objective re-prioritises the plan for the newly requested result', async () => {
  const order = [];
  const scheduler = newScheduler(async ({ alternative, target }) => { order.push([String(alternative.modelKey).toUpperCase(), target.key]); return okJob(); });
  const live = liveDesign();
  schedule(scheduler, live);
  const requested = allTargets[allTargets.length - 1].key;
  scheduler.schedule({ projectId: P, versionId: V, baseDesignFingerprint: baselineOf(live), foregroundTargetKey: requested, allTargets, live });
  scheduler.clearTimers();
  await scheduler.runNext();
  assert.deepEqual(order[0], ['SUB3-12', requested]);
  scheduler.dispose();
});

test('selecting the product already being prepared waits for that job instead of duplicating it', async () => {
  let release; let started = 0;
  const gate = new Promise((resolve) => { release = resolve; });
  const scheduler = newScheduler(async () => { started += 1; await gate; return okJob(); });
  const live = liveDesign();
  schedule(scheduler, live);
  scheduler.clearTimers();
  let notified = 0;
  scheduler.subscribeStatus(() => { notified += 1; });
  const altFp = buildAlternativeDesignContext(live, 'SUB3-12').baseDesignFingerprint;
  const run = scheduler.runNext();
  assert.equal(scheduler.isEquivalentInFlight(altFp, foreground), true, 'the SUB3-12 / selected objective job is in flight');
  assert.equal(scheduler.isEquivalentInFlight(altFp, allTargets[1].key), false, 'a different objective is not equivalent');
  assert.equal(scheduler.isEquivalentInFlight(baselineOf(live), foreground), false, 'the current design is not equivalent');
  // The designer selects SUB3-12: the baseline moves to the in-flight identity.
  scheduler.suspend(altFp, foreground);
  assert.equal(scheduler.running, true, 'the equivalent job keeps running');
  assert.equal(scheduler.stats.interrupted, 0);
  release();
  await run;
  assert.equal(started, 1, 'no second calculation started');
  assert.equal(hasAlternativeResult(P, V, altFp, foreground), true, 'its result is stored for the owner to reuse');
  assert.equal(scheduler.isEquivalentInFlight(altFp, foreground), false);
  assert.ok(notified >= 2, 'the owner is told when the job starts and ends');
  scheduler.clearTimers();
  scheduler.dispose();
});

test('a different request interrupts the in-flight job at once; the requested identity keeps its prepared results', async () => {
  const scheduler = newScheduler(async () => okJob());
  const live = liveDesign();
  schedule(scheduler, live);
  await drain(scheduler);
  const altFp = buildAlternativeDesignContext(live, 'SUB3-12').baseDesignFingerprint;
  const otherFp = buildAlternativeDesignContext(live, 'SUB4-12').baseDesignFingerprint;
  assert.ok(hasAlternativeResult(P, V, altFp, foreground) && hasAlternativeResult(P, V, otherFp, foreground));
  scheduler.suspend(altFp, foreground);
  assert.ok(hasAlternativeResult(P, V, altFp, foreground), 'the requested design keeps every prepared objective');
  assert.equal(hasAlternativeResult(P, V, otherFp, foreground), false, 'results for other designs are released');
  scheduler.dispose();

  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const busy = newScheduler(async () => { await gate; return okJob(); });
  schedule(busy, live);
  busy.clearTimers();
  const run = busy.runNext();
  busy.suspend(otherFp, foreground); // not the job in flight (SUB3-12)
  assert.equal(busy.stats.interrupted, 1, 'a non-equivalent job yields immediately');
  assert.equal(busy.running, false);
  release();
  await run;
  assert.equal(alternativeCacheSize(), 0, 'the superseded job stored nothing');
  busy.dispose();
});

test('interaction cancels the in-flight job, discards its result and requeues it first', async () => {
  let release;
  let cancelled = 0;
  const scheduler = newScheduler(({ handle }) => new Promise((resolve) => {
    release = () => resolve(okJob());
    const originalCancel = handle.cancel.bind(handle);
    handle.cancel = () => { cancelled += 1; originalCancel(); };
  }));
  schedule(scheduler, liveDesign());
  scheduler.clearTimers();
  const pending = scheduler.runNext();
  assert.equal(scheduler.running, true);
  const first = scheduler.currentJob.id;
  scheduler.interrupt();
  release();
  await pending;
  assert.equal(cancelled, 1);
  assert.equal(scheduler.stats.completed, 0, 'an obsolete result is never stored');
  assert.equal(alternativeCacheSize(), 0);
  assert.equal(scheduler.queue[0].id, first);
  assert.equal(scheduler.running, false);
  scheduler.dispose();
});

test('a small movement keeps the plan; every result is recalculated exactly and none is reused as current', async () => {
  const scheduler = newScheduler(async () => okJob());
  const base = liveDesign();
  schedule(scheduler, base);
  await drain(scheduler);
  assert.equal(scheduler.stats.completed, 6);
  const moved = liveDesign({ shiftMm: 6 });
  const planned = scheduler.stats.planned;
  assert.equal(schedule(scheduler, moved), 6);
  assert.equal(scheduler.lastMovement.tier, MOVEMENT_TIERS.APPROXIMATE);
  assert.equal(scheduler.stats.retainedPlans, 1);
  assert.equal(scheduler.stats.planned, planned, 'the plan is not rebuilt');
  assert.equal(alternativeCacheSize(), 0, 'results for the old geometry are released');
  const stale = buildAlternativeDesignContext(base, 'SUB3-12').baseDesignFingerprint;
  assert.equal(hasAlternativeResult(P, V, stale, foreground), false);
  await drain(scheduler);
  const fresh = buildAlternativeDesignContext(moved, 'SUB3-12').baseDesignFingerprint;
  assert.notEqual(fresh, stale);
  assert.ok(hasAlternativeResult(P, V, fresh, foreground));
  scheduler.dispose();
});

test('cumulative movement from the last completed geometry, and non-positional changes, replan', async () => {
  const scheduler = newScheduler(async () => okJob());
  schedule(scheduler, liveDesign());
  await drain(scheduler);
  // 6 mm completes against the 6 mm geometry; a further 6 mm is 6 mm from that anchor (retained).
  schedule(scheduler, liveDesign({ shiftMm: 6 }));
  await drain(scheduler);
  schedule(scheduler, liveDesign({ shiftMm: 12 }));
  assert.equal(scheduler.stats.retainedPlans, 2);
  // 60 mm from the anchor is outside the interactive band: a full replan.
  const before = scheduler.stats.replans;
  schedule(scheduler, liveDesign({ shiftMm: 72 }));
  assert.equal(scheduler.stats.replans, before + 1);
  // A different product is a different design, never a movement.
  const replansAfterMove = scheduler.stats.replans;
  schedule(scheduler, liveDesign({ shiftMm: 72, model: 'SUB3-12' }));
  assert.equal(scheduler.stats.replans, replansAfterMove + 1);
  assert.equal(scheduler.lastMovement.tier, MOVEMENT_TIERS.SUPERSEDED);
  scheduler.dispose();
});

test('suspending on a moved baseline releases obsolete results; a held scheduler starts nothing', async () => {
  let started = 0;
  const scheduler = newScheduler(async () => { started += 1; return okJob(); });
  const base = liveDesign();
  schedule(scheduler, base);
  await drain(scheduler);
  assert.ok(alternativeCacheSize() > 0);
  scheduler.suspend(baselineOf(base));
  assert.ok(alternativeCacheSize() > 0, 'same baseline: results kept');
  scheduler.suspend(baselineOf(liveDesign({ shiftMm: 40 })));
  assert.equal(alternativeCacheSize(), 0);
  const count = started;
  scheduler.queue = scheduler.plan.slice();
  await scheduler.runNext();
  assert.equal(started, count, 'a suspended scheduler starts nothing');
  scheduler.release();
  scheduler.clearTimers();
  await scheduler.runNext();
  assert.equal(started, count + 1, 'work resumes only after release');
  scheduler.dispose();
});

test('disposal releases everything and leaves nothing running', async () => {
  const scheduler = newScheduler(async () => okJob());
  schedule(scheduler, liveDesign());
  await drain(scheduler);
  scheduler.dispose();
  assert.equal(alternativeCacheSize(), 0);
  assert.equal(scheduler.hasWork(), false);
});

test('a prepared alternative has the exact sources the app derives when that model is selected', async () => {
  const { bassInputAdapter } = await import('../src/components/utils/subwooferInstanceMigration.js');
  const { buildAuthoritativeBassSources } = await import('../src/components/room/bass/useAuthoritativeBassResponse.js');
  const instances = (model) => [
    { id: 'front-sub-L', model, enabled: true, position: { x: 1.3, y: 0.1275 }, bottomHeightM: 0.1, rotationDeg: 0, legacyGroup: 'front', gainDb: -1, delayMs: 2.5, polarity: 1 },
    { id: 'front-sub-R', model, enabled: true, position: { x: 2.7, y: 0.1275 }, bottomHeightM: 0.1, rotationDeg: 0, legacyGroup: 'front', gainDb: 0, delayMs: 0, polarity: 1 },
  ];
  const meta = { frontOrientation: 'vertical' };
  const sourcesFor = (model) => {
    const items = bassInputAdapter(instances(model), meta);
    return { items, sources: buildAuthoritativeBassSources({ frontSubsLive: items, rearSubsLive: [], frontSubsCfg: {}, rearSubsCfg: {}, autoAlignDelays: {}, amplifierPowerPerSubW: 1000 }) };
  };
  const live = sourcesFor('SUB2-12');
  const base = liveDesign();
  const liveInputs = {
    ...base, sources: live.sources, subItems: live.items,
    fingerprintInputs: { ...base.fingerprintInputs, sources: live.sources },
  };
  for (const model of ['SUB3-12', 'SUB4-12']) {
    const real = sourcesFor(model).sources;
    const alt = buildAlternativeDesignContext(liveInputs, model).altSources;
    assert.equal(alt.length, real.length);
    alt.forEach((source, i) => {
      assert.equal(source.id, real[i].id);
      assert.equal(source.modelKey, real[i].modelKey);
      assert.ok(Math.abs(source.z - real[i].z) < 1e-9, `${model} z ${source.z} vs ${real[i].z}`);
      assert.equal(source.x, real[i].x);
      assert.equal(source.y, real[i].y);
      assert.deepEqual(source.tuning, real[i].tuning);
    });
  }
});
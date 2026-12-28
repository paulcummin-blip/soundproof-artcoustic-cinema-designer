// SEAT-12A: one candidate library, one installation decision, one installed geometry.
import test from 'node:test';
import assert from 'node:assert/strict';
import { stage1CandidateLibrary } from '@/components/room/bass/stage1/stage1CandidateLibrary';
import { buildPhysicalArrangementFingerprint as fp } from '@/components/room/bass/stage1/stage1PhysicalArrangementFingerprint';
import { layoutCandidates } from '@/components/room/bass/seatingGuide/layoutSelection';
import { canPlanBass, guideInputs } from '@/components/room/bass/seatingGuide/guideInputs';
import { buildAuthoritativeBassSources } from '@/components/room/bass/useAuthoritativeBassResponse';
import { bassInputAdapter } from '@/components/utils/subwooferInstanceMigration';
import { applyBottomHeightChange } from '@/components/utils/subwooferInstanceCompatibility';

const rooms = {
  projector: {widthM: 5.5, lengthM: 7.2, heightM: 2.7, screenWidthM: 3.5},
  tv: {widthM: 4.5, lengthM: 5.5, heightM: 2.4, screenWidthM: 1.85},
};

test('the Guide offers only candidates of the shared library, judged the same way', () => {
  for (const room of Object.values(rooms)) for (const quantity of [1, 2, 4]) {
    const {existing, added, buildable} = stage1CandidateLibrary(quantity, room);
    const shared = new Set([...existing, ...added].filter(buildable).map(fp));
    const guide = layoutCandidates(room, quantity);
    assert.ok(guide.length && guide.every(c => shared.has(fp(c))));
  }
});

test('front quarter with rear corners, and front positions outside a TV or screen', () => {
  const at = points => fp({sources: points.map(([xNorm, yNorm]) => ({xNorm, yNorm}))});
  for (const room of Object.values(rooms)) {
    const has = (quantity, points) => layoutCandidates(room, quantity).some(c => fp(c) === at(points));
    assert.ok(has(4, [[0.25, 0], [0.75, 0], [0, 1], [1, 1]]));
    assert.ok(has(2, [[0, 0], [1, 0]]));
    assert.ok(has(1, [[0, 0]]));
  }
});

const instance = (id, legacyGroup, x, y, bottomHeightM) => ({id, legacyGroup, enabled: true, model: '',
  position: {x, y}, bottomHeightM, gainDb: -2, delayMs: 3, polarity: -1});

test('preliminary geometry gives way to the specified instances and their tuning', () => {
  const draft = [instance('f', 'front', 1.4, 0.14, 0.8), instance('r', 'rear', 4.9, 7.06, 0.1)];
  const state = {isProjectHydrationReady: true, subwooferInstancesStatus: 'valid', subwooferInstances: draft};
  const authority = {normalizedPhysicsOptions: {}, autoAlignDelays: {f: 1}};
  const preliminary = [{id: 'guide-1', x: 1, y: 0.1, z: 1.1, tuning: {}}];
  const seats = [{x: 2.75, y: 4.4, z: 1.2}];
  assert.ok(canPlanBass(state));
  assert.equal(guideInputs(state, authority, rooms.projector, seats, preliminary).subsForSimulation, preliminary);

  const specified = draft.map(i => ({...i, model: 'SUB3-12'}));
  const heights = applyBottomHeightChange(specified, 'front', 0.5);
  assert.equal(heights[0].bottomHeightM, 0.5);
  assert.equal(heights[1].bottomHeightM, 0.1);
  const moved = heights.map(i => i.id === 'f' ? {...i, position: {x: 2, y: 0.14}} : i);
  const live = {...state, subwooferInstances: moved};
  assert.ok(!canPlanBass(live));
  const guide = guideInputs(live, authority, rooms.projector, seats, preliminary).subsForSimulation;
  const installed = bassInputAdapter(moved);
  const performance = buildAuthoritativeBassSources({autoAlignDelays: authority.autoAlignDelays,
    frontSubsLive: installed.filter(s => s.group === 'front'), rearSubsLive: installed.filter(s => s.group === 'rear')});
  assert.equal(guide[0].x, 2);
  for (const [i, source] of guide.entries()) {
    const other = performance[i];
    assert.deepEqual([source.x, source.y, source.z], [other.x, other.y, other.z]);
    assert.equal(source.tuning.delayMs, other.tuning.delayMs);
    assert.equal(source.tuning.gainDb, other.tuning.gainDb);
    assert.equal(source.tuning.polarity === -1 || source.tuning.polarity === 180, other.tuning.polarity === 180);
  }
});
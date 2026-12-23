// ADI-POS-01B. Initial placement, proved through the REAL System Designer path:
// the real panel handlers install the speakers, the real plan effects run, and
// every grade is read from the real RP22 engine. Disposable cinemas only.
import test from 'node:test';
import assert from 'node:assert/strict';
import './_placement-loader.mjs';

const { ROOMS, door } = await import('./fixtures/initialPlacementRooms.mjs');
const { openDesign, newDesign, readLevels } = await import('./fixtures/initialPlacementHarness.mjs');
const { assessPlacement } = await import('@/components/room/placement/placementAssessment');
const { conflictingRoles, resolveObstructions } = await import('@/components/room/placement/placementFeasibility');
const { shiftMoves, FITTING_SHIFTS } = await import('@/components/room/placement/selectInitialPlacement');
const { applyMoves } = await import('@/components/room/placement/placementCandidates');
const { serializeProject } = await import('@/components/utils/serializeProject');
const { computeP17ForAllSeats } = await import('@/components/utils/rp22HfOffAxis');
const { getSpeakerModelMeta } = await import('@/components/models/speakers/registry');

const named = (name) => ROOMS.find((r) => r.name === name);
const xy = (list) => Object.fromEntries(list.map((s) => [s.role, s.position && [s.position.x, s.position.y, s.position.z]]));
const surroundRoles = (list) => new Set(list.map((s) => s.role).filter((r) => !/^F/.test(r)));

function install(room, { off = false, models = [] } = {}) {
  globalThis.__placementOff = off;
  const d = openDesign(room);
  d.chooseSurrounds(models[0]);
  if (!/\.1$/.test(room.layout)) d.chooseOverheads(models[1]);
  globalThis.__placementOff = false;
  return d;
}
function context(room) {
  return { dims: room.dims, rsp: room.rsp, seats: room.seats, aimState: globalThis.__app, splConfig: globalThis.__app.splConfig,
    getEffectiveSplInputs: globalThis.__app.getEffectiveSplInputs, obstructions: resolveObstructions(room.elements, room.dims) };
}
const conflicts = (d, room) => [...conflictingRoles(d.speakers(), surroundRoles(d.speakers()), context(room))];
const short = (levels, room) => {
  const rows = [levels.room, levels.seats.mlp, ...room.seats.filter((s) => s.priority === 'primary').map((s) => levels.seats[s.id])];
  return rows.flatMap(Object.values).filter((l) => l < 2).length;
};
const mirrored = (d, room) => [['SL', 'SR'], ['SBL', 'SBR'], ['LW', 'RW'], ['TFL', 'TFR'], ['TML', 'TMR'], ['TRL', 'TRR']]
  .filter(([l]) => d.at(l)).every(([l, r]) => Math.abs(d.at(l).x + d.at(r).x - room.dims.widthM) < 0.002 && Math.abs(d.at(l).y - d.at(r).y) < 0.002);

const runs = ROOMS.map((room) => {
  const before = install(room, { off: true });
  const was = before.levels();
  const old = xy(before.speakers());
  before.close();
  const after = install(room);
  return { room, was, old, now: after.levels(), after, moved: JSON.stringify(old) !== JSON.stringify(xy(after.speakers())) };
});
const run = (name) => runs.find((r) => r.room.name === name);

test('the placement assessment equals the live RP22 engine for every cinema', () => {
  for (const { room, after } of runs) {
    const mine = assessPlacement(after.speakers(), context(room));
    assert.deepEqual({ room: mine.room, seats: mine.seats }, readLevels(after.store.engine, room), room.name);
  }
});

test('no cinema loses an achieved target, and five of eight improve', () => {
  for (const { room, was, now } of runs) {
    for (const [a, b] of [[was.room, now.room], ...Object.keys(was.seats).map((id) => [was.seats[id], now.seats[id]])]) {
      for (const [p, level] of Object.entries(a)) if (level >= 2) assert.ok(b[p] >= 2, `${room.name} ${p}`);
    }
  }
  assert.deepEqual(runs.filter((r) => !r.moved).map((r) => r.room.name),
    ['Compact single-row 5.1.2', 'Single-row 5.1.4', 'Off-centre, low ceiling 5.1.4']);
  for (const r of runs.filter((x) => x.moved)) assert.ok(short(r.now, r.room) < short(r.was, r.room), r.room.name);
});

test('the wide cinema keeps its P5 gain and overheads stay inside their zones where performance permits', () => {
  const wide = run('Wide shallow 7.2.4');
  assert.equal(wide.was.seats.mlp.p5, 1);
  assert.ok(wide.now.seats.mlp.p5 >= 2);
  for (const name of ['Single-row 7.2.4', 'Two-row 7.2.4', 'Two-row 9.4.6', 'Wide shallow 7.2.4', 'Narrow long 7.2.4']) {
    assert.equal(run(name).was.room.p11, 1, name);
    assert.equal(run(name).now.room.p11, 4, name);
  }
});

test('pairs stay mirrored, cabinets stay clear and 50 mm fitting changes keep every achieved target', () => {
  let checks = 0;
  for (const { room, after, now } of runs) {
    assert.ok(mirrored(after, room), room.name);
    assert.deepEqual(conflicts(after, room), [], room.name);
    const moved = after.speakers().filter((s) => s.positionSource === 'initial');
    const ctx = context(room);
    for (const group of [/^S|W$/, /^T/]) {
      const moves = Object.fromEntries(moved.filter((s) => group.test(s.role)).map((s) => [s.role, { x: s.position.x, y: s.position.y }]));
      if (!Object.keys(moves).length) continue;
      for (const [dx, dy] of FITTING_SHIFTS) {
        checks += 1;
        const near = assessPlacement(applyMoves(after.speakers(), shiftMoves(moves, dx, dy)), ctx);
        for (const id of Object.keys(now.seats)) for (const [p, level] of Object.entries(now.seats[id])) {
          if (level >= 2) assert.ok(near.seats[id][p] >= 2, `${room.name} ${id} ${p} at ${dx},${dy}`);
        }
      }
    }
  }
  console.log(`fitting tolerance checks: ${checks}`);
  assert.ok(checks >= 20);
});

test('P17 follows position alone: same equipment, seats, aim and settings, different coverage angle', () => {
  const room = named('Single-row 7.2.4');
  const at = (x, y) => computeP17ForAllSeats({ seats: room.seats, mlpPos: room.rsp, roomHeightM: room.dims.heightM, appState: {}, getSpeakerModelMeta,
    getCanonicalRole: (r) => r, speakers: [{ role: 'TFL', model: 'architect-2-1', position: { x, y, z: 2.45 } }] })[room.seats[2].id];
  const [far, near] = [at(1.25, 2.27), at(1.25, 2.92)];
  assert.ok(near.windowLevelNumber > far.windowLevelNumber, JSON.stringify([far.windowLevel, near.windowLevel]));
  assert.deepEqual(near.windows ?? null, far.windows ?? null);
});

test('a doorway moves both sides together, judged on the cabinet and not its centre', () => {
  const room = { ...named('Single-row 5.1.4'), layout: '5.1' };
  const plain = install(room).at('SL').y;
  // The centre clears the opening by 50 mm but half the 200 mm cabinet does not.
  for (const start of [plain - 0.45, plain + 0.05]) {
    const blocked = { ...room, elements: [door('left', start)] };
    const old = install(blocked, { off: true });
    assert.deepEqual(conflicts(old, blocked), ['SL']);
    const d = install(blocked);
    assert.deepEqual(conflicts(d, blocked), []);
    assert.ok(mirrored(d, blocked));
  }
});

test('vertical separation is respected: an element below the cabinet moves nothing', () => {
  const room = { ...named('Single-row 5.1.4'), layout: '5.1' };
  const y = install(room).at('SL').y;
  const low = { ...room, elements: [door('left', y - 0.45, { height: 0.6 })] };
  assert.deepEqual(xy(install(low).speakers()), xy(install(room).speakers()));
});

test('skylight, projector and restricted custom wall conflicts are avoided', () => {
  const room = named('Two-row 7.2.4');
  const plain = install(room);
  const { x, y } = plain.at('TRL');
  const { dims } = room;
  const cases = {
    skylight: { id: 'k', type: 'skylight', surface: 'ceiling', x_m: dims.widthM / 2, y_m: y, length_m: dims.widthM - 1.2, width_m: 0.5 },
    projector: { id: 'p', type: 'projector', wall: 'rear', x_lens_m: x, y_lens_m: y, z_lens_m: dims.heightM - 0.2, body_width_m: 0.46, body_height_m: 0.21, body_depth_m: 0.517 },
    custom: { id: 'c', type: 'custom_wall', restriction: 'on', thickness_m: 0.1, p1: { x: 1.75, y: 7 }, p2: { x: 1.75, y: 7.5 } },
  };
  for (const [name, element] of Object.entries(cases)) {
    const blocked = { ...room, elements: [element] };
    assert.ok(conflictingRoles(plain.speakers(), surroundRoles(plain.speakers()), context(blocked)).size, `${name} is a real conflict`);
    assert.deepEqual(conflicts(install(blocked), blocked), [], name);
  }
  // Unrestricted custom walls are drawings, not exclusions.
  const open = { ...room, elements: [{ ...cases.custom, restriction: 'off' }] };
  assert.deepEqual(xy(install(open).speakers()), xy(plain.speakers()));
});

test('one side may move alone when no mirrored position is clear, and none is invented when nothing is', () => {
  const room = { ...named('Single-row 5.1.4'), layout: '5.1' };
  const { lengthM } = room.dims;
  const most = { ...room, elements: [door('left', 0, { length_m: 4.75 }), door('right', 4.4, { id: 'd2', length_m: lengthM - 4.4 })] };
  const d = install(most);
  assert.deepEqual(conflicts(d, most), []);
  assert.ok(!mirrored(d, most));
  const all = { ...room, elements: [door('left', 0, { length_m: lengthM })] };
  assert.deepEqual(xy(install(all).speakers()), xy(install(all, { off: true }).speakers()), 'the existing start and its existing warning remain');
});

test('initialisation happens once, in the update that installs the speakers', () => {
  const room = named('Two-row 9.4.6');
  const d = openDesign(room);
  d.chooseSurrounds();
  d.chooseOverheads();
  const settled = xy(d.speakers());
  const seen = new Set(d.store.history.filter((l) => l.some((s) => s.role === 'TFL' && s.model)).map((l) => JSON.stringify(xy(l))));
  assert.equal(seen.size, 1, 'no intermediate overhead position is ever drawn');
  d.update((l) => [...l]);
  d.setRoom({ ...room });
  d.chooseOverheads('architect-4-2');
  d.chooseSurrounds('evolve-1-1');
  const later = xy(d.speakers());
  for (const role of Object.keys(settled)) assert.ok(Math.abs(later[role][1] - settled[role][1]) < 0.03, `${role} keeps its place when the model changes`);
});

test('a saved, duplicated or shared design reopens with identical positions', () => {
  for (const { room, after } of runs) {
    const saved = JSON.parse(JSON.stringify(serializeProject({ placedSpeakers: after.speakers() }))).selected_speakers;
    const again = { ...room, surroundModel: 'evolve-2-1', overheadModel: 'architect-2-1' };
    const d = openDesign(again, saved);
    d.update((l) => [...l]);
    d.setRoom({ ...again });
    assert.deepEqual(xy(d.speakers()), xy(after.speakers()), room.name);
    d.close();
  }
});

test('the real restore path returns the saved positions, even beside an older position record', async () => {
  const { hydrateProjectIntoAppState } = await import('@/components/utils/hydrateProjectIntoAppState');
  const { room, after } = run('Two-row 9.4.6');
  const saved = JSON.parse(JSON.stringify(serializeProject({ placedSpeakers: after.speakers() }))).selected_speakers;
  let system = { placedSpeakers: [] };
  hydrateProjectIntoAppState({
    id: 'disposable', dolby_config: room.layout, selected_speakers: saved, seating_positions: [], subwooferInstances: [],
    room_width: room.dims.widthM, room_length: room.dims.lengthM, room_height: room.dims.heightM,
    spl_speaker_nodes: saved.map((s) => ({ role: s.role, position: { x: 1, y: 1, z: 1 }, x: 1, y: 1, z: 1 })),
  }, {}, { setSpeakerSystem: (u) => { system = typeof u === 'function' ? u(system) : u; } });
  const restored = xy(system.placedSpeakers);
  for (const s of saved.filter((x) => x.positionSource === 'initial')) {
    assert.deepEqual(restored[s.role], [s.position.x, s.position.y, s.position.z], s.role);
  }
});

test('designs saved before this change are untouched, even at the old defaults', () => {
  for (const { room } of runs) {
    const old = install(room, { off: true }).speakers();
    const d = openDesign({ ...room, surroundModel: 'evolve-2-1', overheadModel: 'architect-2-1' }, JSON.parse(JSON.stringify(old)));
    d.update((l) => [...l]);
    assert.deepEqual(xy(d.speakers()), xy(old), room.name);
  }
});

test('manual positions, and channels already installed, are never displaced', () => {
  const room = named('Two-row 7.2.4');
  const d = openDesign(room);
  d.chooseSurrounds();
  d.update((l) => l.map((s) => (s.role === 'SL' ? { ...s, positionSource: 'user', position: { ...s.position, y: 3.33 } } : s)));
  const before = xy(d.speakers());
  d.chooseOverheads();
  const now = xy(d.speakers());
  for (const role of Object.keys(before).filter((r) => !/^T/.test(r))) assert.deepEqual(now[role], before[role], role);
  assert.equal(d.at('SL').y, 3.33);

  // A position set by hand before a model is chosen is the designer's too.
  const list = newDesign(room).map((s) => (s.role === 'TFL' ? { ...s, positionSource: 'user', position: { ...s.position, x: 1.11, y: 1.23 } } : s));
  const e = openDesign(room, list);
  e.chooseOverheads();
  assert.deepEqual([e.at('TFL').x, e.at('TFL').y], [1.11, 1.23]);
});

test('an element added later never moves a designer-positioned speaker', () => {
  const room = named('Two-row 7.2.4');
  const d = install(room);
  d.update((l) => l.map((s) => ({ ...s, positionSource: 'user' })));
  const before = xy(d.speakers());
  const { x, y } = d.at('TRL');
  d.setRoom({ ...room, elements: [door('left', d.at('SL').y - 0.4), { id: 'k', type: 'skylight', x_m: x, y_m: y, length_m: 1, width_m: 1 }] });
  assert.deepEqual(xy(d.speakers()), before);
});
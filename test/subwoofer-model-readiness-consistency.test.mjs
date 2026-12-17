// A recommended subwoofer layout is not a completed bass design. Every readiness
// surface must agree: until each installed subwoofer is a selected product the
// system is incomplete, and nothing presents bass performance as current.
// Run: node --import ./test/_alias-register.mjs --test test/subwoofer-model-readiness-consistency.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

const { resolveMinimumSystem } = await import('@/components/documentWorkflow/minimumSystemCompleteness');
const { resolveDocumentCreation, CREATION_STATUS } = await import('@/components/documentWorkflow/documentCreationReadiness');
const { hasMinimumSystemForAsdr } = await import('@/components/utils/minimumSystemForAsdr');
const { deriveMissingSystemItems } = await import('@/components/engineering/deriveMissingSystemItems');
const { applyGroupModelSelection } = await import('@/components/utils/subwooferModelSelection');
const { drawableSubwoofers, resolveGroupModelDisplay } = await import('@/components/utils/subwooferDrawingAuthority');
const { engineeringPublicationPreflight } = await import('@/components/engineering/engineeringPublicationPreflight');

const spk = (role, model = 'M1', x = 1, y = 1) => ({ role, model, position: { x, y } });
const speakers = [spk('FL'), spk('FC'), spk('FR'), spk('SL'), spk('SR')];
const room = { widthM: 4.5, lengthM: 6, heightM: 2.4 };
const seats = [{ id: 's1', x: 2, y: 3 }];
const sub = (id, group, model, y = 0.2) => ({ id, legacyGroup: group, model, enabled: true, position: { x: 1, y } });

const frontOnly = [sub('f1', 'front', 'SUB2-12'), sub('f2', 'front', 'SUB2-12'), sub('r1', 'rear', ''), sub('r2', 'rear', '')];
const unspecified = frontOnly.map((s) => ({ ...s, model: '' }));
const complete = frontOnly.map((s) => ({ ...s, model: 'SUB2-12' }));

const minimum = (subwooferInstances) => resolveMinimumSystem({ placedSpeakers: speakers, subwooferInstances, roomDims: room, seatingPositions: seats });

test('recommended layout with no products: system incomplete on every surface', () => {
  assert.equal(minimum(unspecified).complete, false);
  assert.equal(hasMinimumSystemForAsdr(speakers, { subwooferInstances: unspecified, subwoofers: unspecified }), false);
  assert.deepEqual(
    deriveMissingSystemItems({ placedSpeakers: speakers, subwooferInstances: unspecified, dolbyLayout: '5.1' }),
    ['subwoofer models'],
  );
});

test('front model only: still an incomplete bass design (rear unselected)', () => {
  assert.equal(minimum(frontOnly).complete, false);
  assert.equal(hasMinimumSystemForAsdr(speakers, { subwooferInstances: frontOnly, subwoofers: frontOnly }), false);
});

test('all models selected: complete on every surface', () => {
  assert.equal(minimum(complete).complete, true);
  assert.equal(hasMinimumSystemForAsdr(speakers, { subwooferInstances: complete, subwoofers: complete }), true);
  assert.deepEqual(deriveMissingSystemItems({ placedSpeakers: speakers, subwooferInstances: complete, dolbyLayout: '5.1' }), []);
});

test('valid mixed-model system stays complete', () => {
  const mixed = [sub('f1', 'front', 'SUB2-12'), sub('r1', 'rear', 'SUB3-12')];
  assert.equal(resolveGroupModelDisplay([mixed[0]]) !== '__mixed__', true);
  assert.equal(minimum(mixed).complete, true);
});

test('no subwoofers at all is still reported as a missing subwoofer system', () => {
  assert.deepEqual(
    deriveMissingSystemItems({ placedSpeakers: speakers, subwooferInstances: [], dolbyLayout: '5.1' }),
    ['subwoofer system'],
  );
});

test('document creation says the system is incomplete, never "calculating", while products are unselected', () => {
  const state = resolveDocumentCreation({ systemComplete: minimum(frontOnly).complete, readiness: { loading: false, state: 'preparing' } });
  assert.equal(state.status, CREATION_STATUS.INCOMPLETE);
  assert.equal(state.canCreate, false);
});

test('publication refuses a design whose bass has not been verified', () => {
  const result = engineeringPublicationPreflight({
    projectId: 'p', versionId: 'v', ready: true, isPublishable: false, engineeringSummary: {},
    engineeringFingerprint: 'eng:x', bassReadiness: { ready: false, reason: 'not-verified' },
    reportSnapshot: {}, designState: {}, versions: {}, minimumSystemMet: false,
  });
  assert.equal(result.ready, false);
  assert.equal(result.gates.find((g) => g.key === 'bass_current').ok, false);
  assert.equal(result.gates.find((g) => g.key === 'minimum_system').ok, false);
});

test('screen: selecting a model changes subwoofers only, and only drawable cabinets reach screen clearance', () => {
  const before = JSON.stringify(unspecified);
  const next = applyGroupModelSelection(unspecified, 'front', 'SUB2-12', room, null);
  assert.equal(JSON.stringify(unspecified), before, 'input never mutated');
  assert.ok(Array.isArray(next) && next.length === unspecified.length);
  assert.deepEqual(next.filter((s) => s.legacyGroup === 'rear').map((s) => s.model), ['', ''], 'rear untouched');
  // The screen-clearance input is the drawable list: model-less cabinets never move the screen.
  assert.equal(drawableSubwoofers(unspecified).length, 0);
  assert.equal(drawableSubwoofers(next.map((s) => ({ ...s, modelKey: s.model, group: s.legacyGroup }))).length, 2);
});

test('existing correctly specified system reopens unchanged', () => {
  const next = applyGroupModelSelection(complete, 'front', 'SUB2-12', room, null);
  assert.deepEqual(next, complete);
});
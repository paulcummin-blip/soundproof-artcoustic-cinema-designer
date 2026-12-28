// ADI-INT-01A.2 — regional measurement acceptance.
// Real: the server preference policy, the browser preference store, the unit authority and the
// entry controls. Replaced: the entity layer (in memory) and the SDK client (mock). No live
// account, preference or project is read or written.
import './_measurement-ui-globals.mjs';
import './_mount-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import { act, create } from 'react-test-renderer';
import { preferences } from '../base44/shared/international/policy.js';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const session = new Map();
window.sessionStorage = { getItem: (k) => session.get(k) ?? null, setItem: (k, v) => session.set(k, String(v)), removeItem: (k) => session.delete(k) };

const units = await import('@/components/utils/measurementUnits');
const store = await import('@/components/state/measurementPreferenceStore');
const { base44, projectRecords } = await import('../src/test/mocks/base44ClientMock.mjs');
const { projectUpdates } = await import('../src/test/mocks/projectEntityMock.mjs');
const { setActiveProjectId } = await import('@/components/state/project-session');
const { default: LengthField } = await import('@/components/units/LengthField');
const { default: StepperInput } = await import('@/components/ui/StepperInput');
const { default: HeightInput } = await import('@/components/ui/HeightInput');
const { roomSizeStatement } = await import('@/components/proposal/print/proposalPackAuthority');
const { activeLength } = await import('@/components/utils/activeLengthText');
const { buildRoomSentence } = await import('@/components/adi/designGuidance/adiVisualReportCopy');
const { serializeProject } = await import('@/components/utils/serializeProject');
const { mergeProjectAndVersion } = await import('@/lib/versionAuthority');
const { computeEngineeringFingerprint } = await import('@/components/proposal/engineeringAuthority/engineeringFingerprint');
const { computeStage1Fingerprint } = await import('@/components/room/bass/stage1/stage1Fingerprint');

const { parseLengthInput, formatLengthValue, formatLength } = units;
const mm = (metres) => (metres === null ? null : metres * 1000);
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

// ── A disposable server: accounts in several territories ────────────────────
function table(...rows) {
  return { rows, create: async (row) => { rows.unshift(structuredClone(row)); return row; },
    filter: async (q, _sort, n) => rows.filter((r) => Object.keys(q).every((k) => q[k] === r[k])).slice(0, n) };
}
function server(territory, parent) {
  const entities = { AdiLocalePreference: table(), Project: table({ id: 'p', account_id: 'a', name: 'Disposable' }),
    Account: table({ id: 'a', territory, parent_account_id: parent && 'd' }, ...(parent ? [{ id: 'd', account_type: 'distributor', territory: parent }] : [])) };
  const access = { allowed: true, capabilities: { soundProof: true }, account: { id: 'a' }, isAccountAdmin: true };
  const call = (options = {}) => preferences({ entities, access, userId: 'u', projectId: 'p', action: 'read', ...options });
  return { entities, call, save: (scope, settings, extra) => call({ action: 'save', scope, settings, ...extra }) };
}
/** Sign in as this person: the real store reads this server. */
async function signIn(srv, owner = 'u:a') {
  let reads = 0;
  base44.functions.invokeOptional = async () => { reads += 1; return { status: 'completed', response: { data: await srv.call() } }; };
  await store.loadMeasurementPreferences(owner);
  return reads;
}
const imperial = async () => { session.clear(); await signIn(server('US')); assert.equal(store.getMeasurementSystem(), 'imperial'); };
const metric = async () => { session.clear(); await signIn(server('UK')); assert.equal(store.getMeasurementSystem(), 'metric'); };

test('territory policy reaches the account: options and default', async () => {
  const expected = { IN: [['metric', 'imperial'], 'metric'], US: [['metric', 'imperial'], 'imperial'] };
  for (const t of ['UK', 'GB', 'IE', 'DE', 'FR', 'ES', 'NO', 'CH', 'UK/IE', 'AE', 'AU', null, undefined, '', 'nonsense']) expected[t] = [['metric'], 'metric'];
  for (const [territory, [systems, fallback]] of Object.entries(expected)) {
    const value = territory === 'null' ? null : territory === 'undefined' ? undefined : territory;
    const r = await server(value).call();
    assert.deepEqual([r.measurement.systems, r.effective.units], [systems, fallback], territory);
  }
});

test('Europe cannot choose, keep or inherit imperial', async () => {
  for (const territory of ['UK', 'IE', 'DE']) {
    const srv = server(territory, 'US');
    for (const scope of ['user', 'account']) await assert.rejects(srv.save(scope, { units: 'imperial' }), /Invalid units/);
    assert.equal(srv.entities.AdiLocalePreference.rows.length, 0, 'nothing is stored');
    for (const key of ['user:u', 'account:a', 'account:d']) srv.entities.AdiLocalePreference.rows.push({ scope_key: key, settings: { units: 'imperial', workspace: 'de-DE' } });
    const r = await srv.call();
    assert.equal(r.effective.units, 'metric');
    assert.equal(r.effective.workspace, 'de-DE', 'the rest of the stored preference still applies');
  }
});

test('India and the United States: personal over account, reset, and scope rules', async () => {
  for (const [territory, fallback] of [['IN', 'metric'], ['US', 'imperial']]) {
    const srv = server(territory);
    await srv.save('account', { units: 'metric' });
    assert.equal((await srv.call()).effective.units, 'metric', 'an account default beats the territory default');
    await srv.save('user', { units: 'imperial' });
    assert.equal((await srv.call()).effective.units, 'imperial');
    assert.equal((await srv.call({ userId: 'colleague' })).effective.units, 'metric', 'one person\'s choice is their own');
    await srv.save('user', {}); await srv.save('account', {});
    assert.equal((await srv.call()).effective.units, fallback);
    await assert.rejects(srv.save('project', { units: 'imperial' }), /Unknown field/);
  }
});

test('measurement is independent of language, and English stays the master', async () => {
  const us = server('US'); const uk = server('UK');
  await us.save('user', { workspace: 'de-DE', technical: 'fr-FR', region: 'en-GB' });
  await uk.save('user', { workspace: 'en-US', technical: 'en-US', region: 'en-US' });
  assert.equal((await us.call()).effective.units, 'imperial');
  assert.equal((await uk.call()).effective.units, 'metric');
  assert.equal((await us.call()).master, 'en-GB');
});

test('the browser applies only what the server confirmed for this person', async () => {
  session.clear();
  window.localStorage.setItem('soundproof.measurementSystem', 'imperial');
  assert.equal(store.getMeasurementSystem(), 'metric', 'a cached choice without a policy is metric');
  assert.equal(await signIn(server('US')), 1);
  assert.equal(store.getProjectMeasurementUnit('p'), 'ft');
  assert.equal(await signIn(server('US')), 0, 'read once per session');
  // A European colleague signs in on the same device while the service is unavailable.
  base44.functions.invokeOptional = async () => ({ status: 'failed' });
  await store.loadMeasurementPreferences('other:eu');
  assert.equal(store.getMeasurementSystem(), 'metric');
  assert.equal(await signIn(server('DE'), 'other:eu'), 1);
  assert.equal(store.getProjectMeasurementUnit('p'), 'm');
  // A new session on another device.
  session.clear(); window.localStorage.clear();
  assert.equal(await signIn(server('US'), 'u:a'), 1);
  assert.equal(store.getMeasurementSystem(), 'imperial');
});

test('a late answer for the previous person is discarded', async () => {
  session.clear();
  let release;
  base44.functions.invokeOptional = () => new Promise((resolve) => { release = resolve; });
  const late = store.loadMeasurementPreferences('first:us');
  await new Promise((r) => setTimeout(r, 5));
  await signIn(server('UK'), 'second:uk');
  release({ response: { data: await server('US').call() } });
  await late;
  assert.equal(store.getMeasurementSystem(), 'metric');
});

const CONVERSIONS = [
  [`20' 6"`, 6248], ['20ft 6in', 6248], ['20.5 ft', 6248], [`246"`, 6248], [`12' 3 1/2"`, 3747], ['600 mm', 600],
  [`20'6"`, 6248], ['20 ft 6 in', 6248], ['20 feet 6 inches', 6248], ['20 FT 6 IN', 6248], ['20.5', 6248], ['246 in', 6248],
  ['20’ 6”', 6248], ['20′ 6″', 6248], [`12' 3½"`, 3747], [`12' 3.5"`, 3747], [`147 1/2"`, 3747], [`6'`, 1829], [`5' 12"`, 1829],
  ['60 cm', 600], ['0.6 m', 600], ['0,6 m', 600], ['600mm', 600], ['6248 mm', 6248], ['6,248 mm', 6248], ['12,600 mm', 12600],
];
test('every agreed and equivalent entry converts to the agreed whole millimetre', () => {
  for (const [typed, expected] of CONVERSIONS) {
    assert.equal(Math.round(mm(parseLengthInput(typed, 'ft')) * 1e6) / 1e6, expected, typed);
    assert.ok(units.lengthDraftPattern('ft').test(typed), `${typed} can be typed`);
  }
});

test('unreadable or contradictory entries are refused, never guessed', () => {
  for (const typed of ['', ' ', 'abc', `12' -4"`, `12' 6/0"`, '12 feet seven', `20' 600 mm`, '20ft 600mm', '5 m 20 cm', '12 600 mm', 'about 600 mm',
    '600 mm wide', '1.2.3 m', '1,2,3 mm', '-600 mm', '-3 ft', '0', `0"`, 'NaN', '1e3', '9'.repeat(400)]) {
    assert.equal(parseLengthInput(typed, 'ft'), null, JSON.stringify(typed));
  }
});

// ── The real entry controls ─────────────────────────────────────────────────
function field(Component, props) {
  const commits = [];
  const report = (v) => commits.push(v);
  let tree;
  act(() => { tree = create(React.createElement(Component, { ...props, onCommitM: report, onChange: report })); });
  const input = () => tree.root.findByType('input');
  return { commits, shown: () => input().props.value, invalid: () => input().props['aria-invalid'],
    update: (next) => act(() => tree.update(React.createElement(Component, { ...props, ...next, onCommitM: report, onChange: report }))),
    type(...texts) {
      act(() => input().props.onFocus?.({}));
      for (const value of texts) act(() => input().props.onChange({ target: { value } }));
      act(() => input().props.onBlur?.({}));
    } };
}
const CONTROLS = [['LengthField', LengthField, (v, unit) => ({ valueM: v, unit })], ['StepperInput', StepperInput, (v, unit) => ({ value: v, lengthUnit: unit })]];

test('LCR height opt-in displays whole centimetres without writing a rounded measurement', () => {
  const f = field(StepperInput, {value: 1.426, lengthUnit: 'cm', ordinaryLengthDisplay: true});
  assert.equal(f.shown(), '143');
  f.type(); f.type('143'); f.type('142.6');
  assert.deepEqual(f.commits, [], 'reading and retyping leave exact metres alone');
  f.type('144');
  assert.deepEqual(f.commits, [1.44]);
  assert.equal(field(StepperInput, {value: 1.426, lengthUnit: 'cm'}).shown(), '142.6',
    'other precise length controls remain unchanged');
  assert.equal(field(StepperInput, {value: 1.426, lengthUnit: 'mm', ordinaryLengthDisplay: true}).shown(), '1426');
  assert.equal(field(StepperInput, {value: 1.426, lengthUnit: 'm', ordinaryLengthDisplay: true}).shown(), '1.43');
});

test('entry controls commit an edit once and leave everything else alone', () => {
  for (const [name, Control, props] of CONTROLS) {
    const f = field(Control, props(3.747, 'ft'));
    assert.equal(f.shown(), `12' 3 1/2"`, name);
    f.type(); f.type(`12' 3 1/2"`); f.type(`12'3.5"`); f.type(`147 1/2"`); f.type('rubbish'); f.type(`12' 6/0"`);
    assert.deepEqual(f.commits, [], `${name}: reading, retyping and invalid entry are not edits`);
    f.type('3748 mm');
    assert.deepEqual(f.commits, [3.748], `${name}: a real 1 mm edit is honoured although it reads the same`);
    f.type(`2`, `20`, `20'`, `20' 6"`);
    assert.deepEqual(f.commits, [3.748, 6.248], `${name}: one commit per completed entry`);
  }
  const f = field(LengthField, { valueM: 5, unit: 'ft' });
  act(() => {});
  f.type('rubbish');
  assert.equal(f.shown(), `16' 4 7/8"`, 'an unreadable entry returns to the stored dimension');
});

test('ear and platform heights are committed once in feet and inches', async () => {
  await imperial();
  const f = field(HeightInput, { value: 1.2 });
  assert.equal(f.shown(), `3' 11 1/4"`);
  f.type('3', `3'`, `3' 6`, `3' 6"`);
  assert.deepEqual(f.commits, [1.067], 'no intermediate 3 feet');
  await metric();
  const g = field(HeightInput, { value: 1.2 });
  g.type('1.25');
  assert.deepEqual(g.commits, [1.25]);
});

test('switching units 120 times over every 7 mm from 0.1 to 12 m changes nothing', () => {
  const cycle = ['ft', 'mm', 'ft', 'cm', 'ft', 'm'];
  for (const [name, Control, props] of CONTROLS) {
    for (const stored of [0.1, 0.6, 1.2, 3.747, 6.248, 7.075, 6.2484, 5.000123]) {
      const f = field(Control, props(stored, 'm'));
      for (let i = 0; i < 120; i += 1) {
        f.update(props(stored, cycle[i % 6]));
        f.type(); f.type(f.shown());
      }
      assert.deepEqual(f.commits, [], `${name} ${stored}`);
      f.update(props(stored, 'm'));
      assert.equal(f.shown(), formatLengthValue(stored, 'm'));
    }
  }
  for (let n = 100; n <= 12000; n += 7) {
    const stored = n / 1000; let current = stored;
    for (let i = 0; i < 120; i += 1) {
      const unit = cycle[i % 6]; const parsed = parseLengthInput(formatLengthValue(current, unit), unit);
      if (!units.isDisplayedReading(parsed, current, unit)) current = parsed;
    }
    assert.equal(current, stored);
  }
});

const DESIGN = { roomDims: { widthM: 4.513, lengthM: 6.248, heightM: 2.747 }, roomOrientation: 'length_front',
  seatingPositions: [{ id: 'a', x: 1.6503, y: 4.0117, z: 1.2 }, { id: 'b', x: 2.8627, y: 4.0117, z: 1.2 }],
  subwooferInstances: [{ id: 's', model: 'sub2-12', enabled: true, position: { x: 1.1283, y: 0.21 }, bottomHeightM: 0.05 }] };

test('one design under metres, centimetres, millimetres and imperial is one design', async () => {
  const seen = [];
  for (const unit of ['m', 'cm', 'mm', 'ft']) {
    if (unit === 'ft') await imperial(); else await metric();
    store.hydrateProjectMeasurementUnit('p', unit === 'ft' ? 'm' : unit);
    setActiveProjectId('p');
    assert.equal(store.getProjectMeasurementUnit('p'), unit);
    seen.push(JSON.stringify([serializeProject(structuredClone(DESIGN)), computeEngineeringFingerprint(DESIGN),
      computeStage1Fingerprint({ roomDims: DESIGN.roomDims, rspPosition: { x: 2.2565, y: 4.0117 }, seatingPositions: DESIGN.seatingPositions })]));
  }
  assert.equal(new Set(seen).size, 1);
  assert.doesNotMatch(seen[0], /measurement|"units"|imperial/, 'no unit preference enters the saved design or its identity');
});

test('drawings, reports and the proposal state the same dimension in the same unit', async () => {
  setActiveProjectId('p');
  const room = { dimensions: { length_m: 6.248, width_m: 4.513, height_m: 2.747 } };
  await imperial();
  assert.equal(activeLength(6.248), `20' 6"`);
  assert.equal(roomSizeStatement(room).value, `20' 6" × 14' 9 5/8" × 9' 1/8"`);
  assert.match(buildRoomSentence({ roomDims: DESIGN.roomDims }), /14' 9 5\/8" × 20' 6" × 9' 1\/8" proportions/);
  await metric();
  store.hydrateProjectMeasurementUnit('p', 'mm');
  assert.equal(roomSizeStatement(room).value, '6248 × 4513 × 2747 mm');
  assert.match(buildRoomSentence({ roomDims: DESIGN.roomDims }), /4513 mm × 6248 mm × 2747 mm proportions/);
  // No measured consumer keeps its own fixed unit or appends one to feet and inches.
  assert.doesNotMatch(read('../src/components/report/technical/TechnicalProjectOverview.jsx'), /\} cm`/);
  assert.match(read('../src/components/room/FrontElevation.jsx'), /fmtValue\(w\)\}×\$\{fmtDrawing\(h\)\}`/);
  assert.match(read('../src/components/projects/ProjectCard.jsx'), /effectiveMeasurementUnit\(project\.measurement_unit\)/);
});

test('the project keeps its metric unit across versions, reopening and imperial colleagues', async () => {
  projectRecords.set('p', { id: 'p', measurement_unit: 'cm', room_length: 6.248 });
  const project = projectRecords.get('p');
  for (const version of ['v1', 'v2']) {
    const opened = mergeProjectAndVersion(project, { id: version, design_state: { room_length: 6.248, measurement_unit: 'mm' } });
    assert.equal(opened.measurement_unit, 'cm', 'the unit belongs to the project, not the version');
    assert.equal(opened.room_length, 6.248);
  }
  const before = projectUpdates.length;
  await imperial();
  store.hydrateProjectMeasurementUnit('p', project.measurement_unit);
  assert.equal(store.getProjectMeasurementUnit('p'), 'ft');
  assert.equal(store.effectiveMeasurementUnit('cm'), 'ft');
  await metric();
  assert.equal(store.getProjectMeasurementUnit('p'), 'cm');
  assert.equal(store.effectiveMeasurementUnit('ft'), 'm', 'a stale imperial unit is never shown to a metric account');
  assert.equal(projectUpdates.length, before, 'viewing in another system writes nothing');
});

test('the interface offers exactly what the server permits', () => {
  const page = read('../src/pages/Language.jsx');
  assert.ok(page.includes("(data.measurement?.systems||['metric'])"));
  assert.ok(page.includes('hydrateMeasurementPreferences({units:d.effective?.units,measurement:d.measurement})'));
  assert.match(read('../src/Layout.jsx'), /loadMeasurementPreferences\(measurementOwner\)/);
});

test('ordinary metric presentation is unchanged', () => {
  assert.deepEqual(['m', 'cm', 'mm'].map((u) => formatLength(6.248, u)), ['6.25 m', '625 cm', '6248 mm']);
  assert.deepEqual(['m', 'cm', 'mm'].map((u) => formatLengthValue(6.248, u)), ['6.248', '624.8', '6248']);
});
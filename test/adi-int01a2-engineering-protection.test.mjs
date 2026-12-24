// ADI-INT-01A.2 — changing display units on an open design. The real System Designer placement
// path and the real RP22 engine run on disposable cinemas (see _placement-loader.mjs), while the
// real preference store switches between metres, centimetres, millimetres and imperial.
import test from 'node:test';
import assert from 'node:assert/strict';
import './_placement-loader.mjs';

const memory = new Map();
const storage = { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, String(v)), removeItem: (k) => memory.delete(k) };
globalThis.window ??= new EventTarget();
window.localStorage = storage; window.sessionStorage = storage;

const React = (await import('react')).default;
const { act, create } = await import('react-test-renderer');
const { ROOMS } = await import('./fixtures/initialPlacementRooms.mjs');
const { openDesign } = await import('./fixtures/initialPlacementHarness.mjs');
const store = await import('@/components/state/measurementPreferenceStore');
const { measurementPolicy } = await import('../base44/shared/international/territoryMeasurement.js');

const US = measurementPolicy('US');
const show = (unit) => act(() => {
  store.hydrateMeasurementPreferences({ units: unit === 'ft' ? 'imperial' : 'metric', measurement: US });
  store.hydrateProjectMeasurementUnit('p', unit === 'ft' ? 'm' : unit);
});

for (const name of ['Two-row 9.4.6', 'Narrow long 7.2.4', 'Off-centre, low ceiling 5.1.4']) {
  test(`${name}: 100 unit switches move nothing and recalculate nothing`, () => {
    const room = ROOMS.find((r) => r.name === name);
    show('m');
    const design = openDesign(room);
    design.chooseSurrounds(); design.chooseOverheads();
    let displayed; let updates = 0;
    const Readout = () => { store.useMeasurementPreferenceVersion(); updates += 1; displayed = store.getProjectMeasurementUnit('p'); return null; };
    let readout; act(() => { readout = create(React.createElement(Readout)); });
    const speakers = design.speakers(); const engine = design.store.engine; const levels = JSON.stringify(design.levels());
    const geometry = JSON.stringify(speakers); const renders = design.store.renders;
    for (let i = 0; i < 100; i += 1) {
      const unit = ['ft', 'mm', 'ft', 'cm', 'm'][i % 5];
      show(unit);
      assert.equal(displayed, unit);
    }
    assert.ok(updates > 100, 'the display did follow every switch');
    assert.equal(design.speakers(), speakers, 'the same positions, not equal copies');
    assert.equal(JSON.stringify(design.speakers()), geometry);
    assert.equal(design.store.engine, engine, 'the RP22 engine produced no new result');
    assert.equal(design.store.renders, renders, 'the design was never re-evaluated');
    assert.equal(JSON.stringify(design.levels()), levels);
    act(() => readout.unmount()); design.close();
  });

  test(`${name}: designs opened under each unit are identical`, () => {
    const room = ROOMS.find((r) => r.name === name);
    const results = ['m', 'cm', 'mm', 'ft'].map((unit) => {
      show(unit);
      const design = openDesign(room);
      design.chooseSurrounds(); design.chooseOverheads();
      const result = JSON.stringify([design.speakers(), design.levels()]);
      design.close();
      return result;
    });
    assert.equal(new Set(results).size, 1);
  });
}
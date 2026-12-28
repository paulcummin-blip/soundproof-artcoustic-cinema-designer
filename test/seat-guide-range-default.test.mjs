import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { readGuideSettings, useGuideSettings, useGuideRange } from '@/components/room/bass/seatingGuide/guideStore';
import { setActiveProjectId } from '@/components/state/project-session';

const v1 = 'b44_bass_guide_settings_v1';
const v2 = 'b44_bass_guide_settings_v2';
const memory = (data = {}) => {
  const records = new Map(Object.entries(data));
  return { getItem: key => records.get(key) ?? null, setItem: (key, value) => records.set(key, value) };
};

test('legacy projects inherit the new focus default once; unrelated browser preferences survive', () => {
  const legacy = { existing: { enabled: true, quantity: 4, range: 'standard', picks: { 4: 'corners' } } };
  const storage = memory({ [v1]: JSON.stringify(legacy) });
  assert.deepEqual(readGuideSettings(storage).existing, { ...legacy.existing, range: 'focus' });
  assert.deepEqual(JSON.parse(storage.getItem(v1)), legacy);
  const updated = { existing: { ...legacy.existing, range: 'standard' } };
  storage.setItem(v2, JSON.stringify(updated));
  assert.deepEqual(readGuideSettings(storage), updated, 'a subsequent deliberate 20–120 Hz choice survives cold loading');
});

test('first use defaults to focus and both range controls share subsequent explicit choices', () => {
  const desc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const storage = memory({ [v1]: JSON.stringify({ existing: { enabled: true, range: 'standard', quantity: 4 } }) });
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  let guide, range, update, setRange;
  function Probe() {
    [guide, update] = useGuideSettings();
    [range, setRange] = useGuideRange();
    return null;
  }
  let view;
  try {
    setActiveProjectId('existing');
    act(() => { view = Renderer.create(React.createElement(Probe)); });
    assert.equal(guide.range, 'focus');
    assert.equal(range, 'focus');
    assert.equal(guide.quantity, 4);
    act(() => setRange('standard'));
    assert.equal(guide.range, 'standard');
    assert.equal(JSON.parse(storage.getItem(v2)).existing.range, 'standard');
    act(() => setActiveProjectId('new'));
    assert.equal(guide.range, 'focus');
    assert.equal(range, 'focus');
    act(() => update({ range: 'standard' }));
    assert.equal(range, 'standard');
    act(() => setActiveProjectId('existing'));
    assert.equal(guide.range, 'standard');
  } finally {
    if (view) act(() => view.unmount());
    if (desc) Object.defineProperty(globalThis, 'localStorage', desc);
    else delete globalThis.localStorage;
  }
});

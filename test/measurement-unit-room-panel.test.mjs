// Renders the REAL System Designer Room Dimensions panel for Rydal Mount in each
// unit. Only the app-state / project-session providers are stubbed.
// Run: node --import ./test/_ui-render-loader.mjs --test test/measurement-unit-room-panel.test.mjs
import './_measurement-ui-globals.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import RoomDimensions from '@/components/room/RoomDimensions';
import { hydrateProjectMeasurementUnit } from '@/components/state/measurementPreferenceStore';

const EXPECT = {
  m: { label: 'm', values: ['7.07', '3.41', '2.95'] },
  cm: { label: 'cm', values: ['707', '341', '295'] },
  mm: { label: 'mm', values: ['7070', '3410', '2950'] },
};

const render = () => renderToStaticMarkup(React.createElement(RoomDimensions, {
  disabled: false, speakerPositionsView: 'off', onSpeakerPositionsViewChange() {}, speakerPositionsDisabled: false,
}));

for (const [unit, { label, values }] of Object.entries(EXPECT)) {
  test(`Room Dimensions panel in ${unit}: selector, labels and values`, () => {
    hydrateProjectMeasurementUnit('rydal', unit);
    const html = render();
    // Selector is present above the inputs, with the chosen unit checked.
    for (const u of ['mm', 'cm', 'm']) assert.ok(html.includes(`>${u}</button>`), `selector ${u}`);
    assert.ok(new RegExp(`aria-checked="true"[^>]*>${unit}</button>`).test(html), 'active unit checked');
    assert.ok(html.indexOf('role="radiogroup"') < html.indexOf('id="room-length"'), 'selector precedes inputs');
    // Labels follow the unit.
    for (const name of ['Length', 'Width', 'Height']) assert.ok(html.includes(`${name} (${label})`), `${name} label`);
    // Values: Length, Width, Height of the same physical room.
    for (const id of ['room-length', 'room-width', 'room-height']) {
      const idx = ['room-length', 'room-width', 'room-height'].indexOf(id);
      assert.ok(new RegExp(`id="${id}"[^>]*value="${values[idx]}"|value="${values[idx]}"[^>]*id="${id}"`).test(html), `${id}=${values[idx]}`);
    }
    // Volume is a volume, never a length: unchanged by the unit.
    assert.ok(html.includes('71.12 m³'));
  });
}
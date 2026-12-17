// Loudspeaker panel layout refinement: presentation only.
// Collapsing or expanding the acoustic centre height section changes nothing but
// what is shown: it holds no project state, calls no setter and keeps every
// control mounted, so a position, a saved setting or a calculation cannot change.
import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import AcousticCentreDisclosure from '../src/components/room/loudspeakerGroups/AcousticCentreDisclosure.jsx';
import LoudspeakerGroupLayout from '../src/components/room/loudspeakerGroups/LoudspeakerGroupLayout.jsx';

const h = React.createElement;
const render = (props) => renderToStaticMarkup(h(AcousticCentreDisclosure, props, h('input', { id: 'height-field' })));

test('collapsed: current height, mode and assessment stay visible, controls stay mounted', () => {
  const html = render({ heightText: '1.20 m', modeText: 'Automatic', statusText: 'Ideal', attention: false });
  assert.match(html, /1\.20 m/);
  assert.match(html, /Automatic/);
  assert.match(html, /Ideal/);
  assert.match(html, /aria-expanded="false"/);
  assert.match(html, /hidden/);
  assert.match(html, /id="height-field"/, 'the control is mounted, not removed, while collapsed');
});

test('a manual or out-of-range height opens the section and keeps its warning in the summary', () => {
  const html = render({ heightText: '0.90 m', modeText: 'Manual', statusText: 'Below range', attention: true });
  assert.match(html, /aria-expanded="true"/);
  assert.match(html, /Manual/);
  assert.match(html, /Below range/);
});

test('the disclosure is pure presentation: no project state, setter or engine is reachable from it', () => {
  const source = fs.readFileSync(new URL('../src/components/room/loudspeakerGroups/AcousticCentreDisclosure.jsx', import.meta.url), 'utf8');
  const imports = source.split('\n').filter((line) => /^import /.test(line));
  assert.deepEqual(imports.map((line) => /from '([^']+)'/.exec(line)[1]).sort(), ['lucide-react', 'react']);
  assert.doesNotMatch(source, /updateGlobalSpl|setSpeakers|useAppState|base44|localStorage/);
});

test('both columns render in the shared two-column arrangement, performance first', () => {
  const html = renderToStaticMarkup(h(LoudspeakerGroupLayout, { left: h('i', null, 'L'), right: h('b', null, 'R') }));
  assert.ok(html.indexOf('data-column="performance"') < html.indexOf('data-column="configuration"'));
  assert.match(html, /loudspeaker-group-grid/);
});

test('LCR, Surrounds and Overheads all use the shared layout and the shared RP22 control', () => {
  const read = (path) => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
  for (const path of ['../src/components/room/LCRPanel.jsx', '../src/components/room/UnifiedSurroundsConfig.jsx', '../src/components/room/OverheadChannelsPanel.jsx']) {
    assert.match(read(path), /<LoudspeakerGroupLayout/, path);
  }
  for (const path of ['../src/components/room/LCRPanel.jsx', '../src/components/room/SpeakerPlacement.jsx', '../src/components/room/OverheadChannelsPanel.jsx']) {
    assert.match(read(path), /<Rp22ResultControl/, path);
  }
});
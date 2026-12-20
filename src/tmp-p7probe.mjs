// Temporary probe: confirms the P7 drawing takes the design's LCR aim.
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
globalThis.React = React;

const mod = await import('@/components/report/client/ClientP7FrontWides.jsx');
const C = mod.default;

const p7Data = {
  level: 'L2',
  maxDeviation: 6.1,
  perSide: { LW: { deviation: 6.1 }, RW: { deviation: 3.5 } },
  lwPos: { x: 0.6, y: 3.2 },
  rwPos: { x: 3.9, y: 3.2 },
  flPos: { x: 1.2, y: 0.4 },
  frPos: { x: 3.3, y: 0.4 },
  slPos: { x: 0.1, y: 4.0 },
  srPos: { x: 4.4, y: 4.0 },
  rsp: { x: 2.5, y: 4.2 },
  idealPoints: { LW: { x: 0.1, y: 2.2 }, RW: { x: 4.4, y: 2.2 } },
};

const base = {
  p7Data,
  roomDims: { widthM: 4.5, lengthM: 6.0, heightM: 2.4 },
  screenFrontPlaneM: 0.2,
  screenWidthM: 3,
};

const speakers = [
  { role: 'FL', model: 's150', position: { x: 1.2, y: 0.4 } },
  { role: 'FR', model: 's150', position: { x: 3.3, y: 0.4 } },
];

const render = (extra) => renderToStaticMarkup(React.createElement(C, { ...base, ...extra }));

const legacy = render({});
const flat = render({ lcrAimMode: 'flat', placedSpeakers: speakers });
const angled = render({ lcrAimMode: 'angled', placedSpeakers: speakers });

console.log('component loaded:', typeof C);
console.log('legacy length:', legacy.length);
console.log('has svg:', legacy.includes('<svg'));
console.log('marker groups:', (legacy.match(/report-speaker/g) || []).length);
console.log('legacy === flat:', legacy === flat);
console.log('angled !== flat:', angled !== flat);
console.log('head:', legacy.slice(0, 200));
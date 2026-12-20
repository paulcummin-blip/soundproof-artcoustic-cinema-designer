import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { selectClientBassPerformance } from '@/components/report/client/selectClientBassPerformance.js';
import PrintBassCapabilityContent from '@/components/report/client/print/PrintBassCapabilityContent.jsx';

const summary = JSON.parse(readFileSync('/tmp/summary.json', 'utf8'));
const bass = selectClientBassPerformance(summary, []);
const html = renderToStaticMarkup(React.createElement(PrintBassCapabilityContent, { bassPerformance: bass, heading: 'Dynamic Range' }));
const idx = html.indexOf('P18 — Low-Frequency');
console.log(html.slice(idx, idx + 1400).replace(/></g, '>\n<'));

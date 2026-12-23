import React from 'react';
import { TREATMENTS } from './artworkTreatments';

const percent = (value) => `${Math.round(value * 100)}%`;
const COLUMNS = [
  ['Treatment', (m) => TREATMENTS[m.id].label],
  ['Darkest', (m) => m.darkest],
  ['Mean in inked area', (m) => m.mean],
  ['Below 128', (m) => percent(m.below128)],
  ['Below 192', (m) => percent(m.below192)],
  ['Cabinet edge visible', (m) => percent(m.edge)],
  ['Separate white areas', (m) => m.areas],
  ['Spill past cabinet', (m) => (m.spill ? `${m.spill} px` : 'None')],
  ['Added per line side', (m) => `${m.growthPx.toFixed(1)} px`],
  ['Image', (m) => `${m.kb} KB`],
  ['Treatment time', (m) => `${m.ms} ms`],
];

/** What the finished PDF contains and how it renders at 100%, per candidate. */
export default function TreatmentMeasures({ measures }) {
  const [first] = measures;
  return (
    <div className="space-y-2">
      <h3 className="text-base">Measurements</h3>
      <p className="text-sm text-muted-foreground">
        Source and embedded image {first.source.width} × {first.source.height} px. Printed cabinet {first.wMm.toFixed(2)} × {first.hMm.toFixed(2)} mm, {first.renderPx} px at 100%.
        Brightness runs from 0 (black) to 255 (white). Fewer white areas than the original means details have closed up.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead><tr>{COLUMNS.map(([name]) => <th key={name} className="py-2 pr-4 align-bottom font-normal text-muted-foreground">{name}</th>)}</tr></thead>
          <tbody>{measures.map((m) => (
            <tr key={m.id} className="border-t border-border">{COLUMNS.map(([name, read]) => <td key={name} className="whitespace-nowrap py-2 pr-4">{read(m)}</td>)}</tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  );
}
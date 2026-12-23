import React from 'react';
import ProofArea from './ProofArea';
import { PROOF_PAGES } from './runElevationProof';

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The before and after PDFs side by side, then what their files contain. */
export default function ProofResults({ result, zoom, sheet, name }) {
  const { before, after, placements, layers } = result;
  const shown = placements.filter((entry) => entry.pageNumber === sheet);
  const why = Object.entries(after.artwork?.why || {}).map(([k, v]) => `${k} ${v}`).join(', ');
  return (
    <div className="space-y-6">
      <div className="space-y-1 text-sm">
        <p>Flattened: {before.pages} pages, {before.kb} KB, {before.totalMs} ms (elevations {before.prepareMs} ms)</p>
        <p>Original artwork: {after.pages} pages, {after.kb} KB, {after.totalMs} ms (elevations {after.prepareMs} ms, of which artwork {after.artwork?.prep} ms; embedding {after.artwork?.emb} ms)</p>
        <p>Sheets {after.artwork?.ok} of {after.artwork?.el}. Placements {after.artwork?.pl} from {after.artwork?.im} images. Kept flattened: {after.artwork?.fb || 0} placements, {after.artwork?.sfb || 0} sheets {why}. Drawings reused in recovery: {after.reused}</p>
        <p>Whole-sheet difference (0 to 255): {layers.map((l) => `${PROOF_PAGES[l.page - 1]} ${l.difference.toFixed(3)}`).join(', ')}</p>
        <p>Image objects painted, flattened / original: {layers.map((l) => `${PROOF_PAGES[l.page - 1]} ${l.before}/${l.after}`).join(', ')}. First capture of the session: {before.coldMs} ms</p>
        <p>Foreground shift x/y mm: {layers.map((l) => `${PROOF_PAGES[l.page - 1]} ${l.shift ? `${l.shift.x.toFixed(3)}/${l.shift.y.toFixed(3)}` : 'none'}`).join(', ')}</p>
      </div>
      <div className="flex gap-3">
        <button type="button" className="rounded-md border border-border px-3 py-2 text-sm" onClick={() => download(before.blob, `${name}-flattened.pdf`)}>Download flattened PDF</button>
        <button type="button" className="rounded-md border border-border px-3 py-2 text-sm" onClick={() => download(after.blob, `${name}-original-artwork.pdf`)}>Download original artwork PDF</button>
      </div>
      <table className="text-left text-xs">
        <thead><tr>{['Sheet', 'Embedded px', 'Placed mm', 'Angle', 'Centre shift mm', 'Ink at 100% before', 'after', 'Darkest at 100% before', 'after'].map((h) => <th key={h} className="pr-4 font-normal text-muted-foreground">{h}</th>)}</tr></thead>
        <tbody>{placements.map((p, i) => (
          <tr key={i}>{[p.page, p.source, p.placed, p.angle, p.shiftMm.toFixed(3), p.inkBefore.toFixed(1), p.inkAfter.toFixed(1), Math.round(p.darkBefore), Math.round(p.darkAfter)].map((v, c) => <td key={c} className="pr-4">{v}</td>)}</tr>
        ))}</tbody>
      </table>
      {zoom > 1 ? shown.slice(0, 4).map((entry, i) => (
        <div key={i} className="flex flex-wrap gap-4">
          <ProofArea pdf={before.pdf} page={sheet} scale={zoom} box={entry.box} label={`Flattened, ${zoom * 100}%`} />
          <ProofArea pdf={after.pdf} page={sheet} scale={zoom} box={entry.box} label={`Original artwork, ${zoom * 100}%`} />
        </div>
      )) : (
        <div className="flex flex-wrap gap-4">
          <ProofArea pdf={before.pdf} page={sheet} scale={zoom} label="Flattened" />
          <ProofArea pdf={after.pdf} page={sheet} scale={zoom} label="Original artwork" />
        </div>
      )}
    </div>
  );
}
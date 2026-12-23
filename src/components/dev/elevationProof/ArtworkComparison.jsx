import React, { useState } from 'react';
import { TREATMENT_IDS, TREATMENTS } from './artworkTreatments';
import { downloadBlob } from './downloadBlob';
import { clearSpeaker, placementBox } from './measureTreatments';
import ProofPane from './ProofPane';
import { buildCandidate } from './runArtworkProof';
import TreatmentMeasures from './TreatmentMeasures';

const ZOOMS = [['fit', 'Fit page'], [1, '100%'], [2, '200%'], [4, '400%'], [8, '800%']];
const button = 'rounded-md border border-border px-3 py-2 text-sm hover:bg-muted';
const select = 'rounded-md border border-border bg-background px-3 py-2 text-sm';
const PAGE_CENTRE = [297, 420];
const middle = ([left, bottom, right, top]) => [(left + right) / 2, (bottom + top) / 2];

/** Two chosen treatments side by side, all six below, every view on the same spot. */
export default function ArtworkComparison({ captured, comparison, name, pair, onPair, initialZoom }) {
  const { pdf, sheets, measures, kb, blob } = comparison;
  const speakers = sheets[0].placements;
  const [zoom, setZoom] = useState(initialZoom);
  const [centre, setCentre] = useState(() => (speakers.length ? middle(placementBox(speakers[clearSpeaker(speakers)])) : PAGE_CENTRE));
  const pageOf = (id) => TREATMENT_IDS.indexOf(id) + 1;
  const view = { pdf, centre, onCentre: setCentre };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Magnification" className="flex flex-wrap gap-1">
          {ZOOMS.map(([value, text]) => (
            <button key={value} type="button" aria-pressed={zoom === value} onClick={() => setZoom(value)}
              className={`${button} ${zoom === value ? 'bg-primary text-primary-foreground hover:bg-primary' : ''}`}>{text}</button>
          ))}
        </div>
        {speakers.map((speaker, i) => (
          <button key={i} type="button" className={button} onClick={() => setCentre(middle(placementBox(speaker)))}>Speaker {i + 1}</button>
        ))}
      </div>
      {!speakers.length && <p className="text-sm">This product is drawn as vector lines, so no image treatment applies to it. All six sheets are identical.</p>}

      <div className="grid gap-6 md:grid-cols-2">
        {pair.map((id, side) => (
          <div key={side} className="min-w-0 space-y-2">
            <select aria-label={side ? 'Compare with' : 'Treatment'} className={`${select} w-full`} value={id}
              onChange={(e) => onPair(side ? [pair[0], e.target.value] : [e.target.value, pair[1]])}>
              {TREATMENT_IDS.map((value) => <option key={value} value={value}>{TREATMENTS[value].label}</option>)}
            </select>
            <ProofPane {...view} page={pageOf(id)} zoom={zoom} title={<span className="block min-h-10">{TREATMENTS[id].note}</span>} />
            <button type="button" className={button} onClick={async () => downloadBlob(await buildCandidate(captured, id), `${name}-${id}.pdf`)}>Download {id}, three sheets</button>
          </div>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">Drag a view to move every view together. On the whole page, click where the enlarged views should look, including the subwoofer, which is vector and never treated.</p>

      <div className="space-y-3">
        <h3 className="text-base">All six treatments</h3>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
          {TREATMENT_IDS.map((id) => (
            <div key={id} className={`min-w-0 rounded-md border p-2 ${pair.includes(id) ? 'border-primary' : 'border-border'}`}>
              <ProofPane {...view} page={pageOf(id)} zoom={zoom} height={200} title={TREATMENTS[id].label} />
              <button type="button" className="mt-2 text-sm underline underline-offset-4" onClick={() => onPair([pair[0], id])}>
                {pair[0] === id ? 'Shown on the left' : pair[1] === id ? 'Shown on the right' : 'Compare'}
              </button>
            </div>
          ))}
        </div>
      </div>

      <button type="button" className={button} onClick={() => downloadBlob(blob, `${name}-comparison.pdf`)}>Download comparison PDF ({pdf.numPages} pages, {kb} KB)</button>
      {measures.length > 0 && <TreatmentMeasures measures={measures} />}
    </div>
  );
}
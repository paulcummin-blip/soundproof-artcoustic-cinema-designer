import React, { useEffect, useState } from 'react';
import ArtworkComparison from './ArtworkComparison';
import { artworkProofDesign, PROOF_PRODUCTS, ROOM_WIDTHS } from './artworkProofDesigns';
import { TREATMENTS } from './artworkTreatments';
import ProofComposition from './ProofComposition';
import { buildComparison, captureProofSheets } from './runArtworkProof';
import { PROOF_PAGES } from './runElevationProof';

const select = 'rounded-md border border-border bg-background px-3 py-2 text-sm';
const WIDTHS = Object.keys(ROOM_WIDTHS).sort((a, b) => a - b);
const oneOf = (value, options, fallback) => (options.includes(value) ? value : fallback);

/** REPORT-09B.2. Candidate artwork treatments, for approval by eye. Never used by a report. */
export default function ArtworkReproduction({ params, set }) {
  const product = oneOf(params.get('product'), Object.keys(PROOF_PRODUCTS), 'q4-3');
  const width = oneOf(params.get('room'), WIDTHS, '10.1');
  const sheet = Number(oneOf(params.get('sheet'), ['1', '2', '3'], '1'));
  const zoom = { 1: 1, 2: 2, 4: 4, 8: 8 }[params.get('zoom')] || 'fit';
  const [pair, setPair] = useState(() => [params.get('left'), params.get('right')].map((id, i) => (TREATMENTS[id] ? id : ['A', 'D'][i])));
  const [captured, setCaptured] = useState(null);
  const [comparison, setComparison] = useState(null);
  const [error, setError] = useState(null);
  const design = `${product}@${width}`;
  const title = `${PROOF_PRODUCTS[product]} · ${width} m room · ${PROOF_PAGES[sheet - 1]} elevation`;

  useEffect(() => {
    let live = true;
    setCaptured(null);
    setError(null);
    // The drawings' fonts and layout settle before the sheets are read.
    const timer = setTimeout(() => {
      captureProofSheets(document.querySelector('[data-proof-composition]'))
        .then((result) => { if (live) setCaptured({ ...result, design }); })
        .catch((failure) => { if (live) setError(failure.message); });
    }, 1500);
    return () => { live = false; clearTimeout(timer); };
  }, [design]);

  useEffect(() => {
    setComparison(null);
    if (captured?.design !== design) return undefined;
    let live = true;
    buildComparison(captured, sheet - 1, title)
      .then((result) => { if (live) setComparison(result); })
      .catch((failure) => { if (live) setError(failure.message); });
    return () => { live = false; };
  }, [captured, design, sheet, title]);

  return (
    <section className="space-y-6">
      <div className="space-y-1">
        <h2 className="text-lg">Artwork reproduction</h2>
        <p className="max-w-2xl text-sm text-muted-foreground">Six treatments of the same sheet. Only the speaker artwork differs. D · Balanced was approved for the affected Q and Evolve raster drawings. A preserves the original comparison. Judge the whole page first, then enlarge.</p>
      </div>
      <div className="flex flex-wrap gap-3">
        <select aria-label="Product" className={select} value={product} onChange={(e) => set('product', e.target.value)}>
          {Object.entries(PROOF_PRODUCTS).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
        </select>
        <select aria-label="Room width" className={select} value={width} onChange={(e) => set('room', e.target.value)}>
          {WIDTHS.map((key) => <option key={key} value={key}>{key} m room</option>)}
        </select>
        <select aria-label="Elevation" className={select} value={sheet} onChange={(e) => set('sheet', e.target.value)}>
          {PROOF_PAGES.map((text, i) => <option key={text} value={i + 1}>{text} elevation</option>)}
        </select>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {!error && !comparison && <p className="text-sm text-muted-foreground">{captured ? 'Preparing six treatments…' : 'Capturing the sheets…'}</p>}
      {comparison && (
        <ArtworkComparison key={title} captured={captured} comparison={comparison} name={`${product}-${width}m-${PROOF_PAGES[sheet - 1].toLowerCase()}`}
          pair={pair} onPair={setPair} initialZoom={zoom} />
      )}
      <ProofComposition key={design} originalArtwork design={artworkProofDesign(product, width)} />
    </section>
  );
}
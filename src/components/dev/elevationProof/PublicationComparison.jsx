import React, { useEffect, useState } from 'react';
import ProofComposition from './ProofComposition';
import { PROOF_DESIGNS } from './proofDesigns';
import { PROOF_FAULTS } from './proofFaults';
import ProofResults from './ProofResults';
import { PROOF_PAGES, runElevationProof } from './runElevationProof';

const ZOOMS = [1, 2, 4, 8];

/** REPORT-09B. The flattened sheet against the original-artwork sheet, with faults. */
export default function PublicationComparison({ params, set }) {
  const [state, setState] = useState({ status: 'idle' });
  const name = PROOF_DESIGNS[params.get('case')] ? params.get('case') : 'reference';
  const fault = PROOF_FAULTS[params.get('fault')] ? params.get('fault') : 'none';
  const zoom = ZOOMS.includes(Number(params.get('zoom'))) ? Number(params.get('zoom')) : 1;
  const sheet = [1, 2, 3].includes(Number(params.get('sheet'))) ? Number(params.get('sheet')) : 1;

  useEffect(() => {
    let live = true;
    setState({ status: 'running' });
    // The drawings' fonts and layout settle before the composition is read.
    const timer = setTimeout(async () => {
      try {
        const result = await runElevationProof(document.querySelector('[data-proof-composition]'), fault);
        if (live) setState({ status: 'ready', result });
      } catch (error) {
        if (live) setState({ status: 'failed', message: `${error.message} ${JSON.stringify(error.captureDiagnostics || '')}` });
      }
    }, 1500);
    return () => { live = false; clearTimeout(timer); };
  }, [name, fault]);

  const select = 'rounded-md border border-border bg-background px-3 py-2 text-sm';
  return (
    <section className="space-y-6">
      <h2 className="text-lg">Flattened and original artwork</h2>
      <div className="flex flex-wrap gap-3">
        <select aria-label="Design" className={select} value={name} onChange={(e) => set('case', e.target.value)}>
          {Object.entries(PROOF_DESIGNS).map(([key, design]) => <option key={key} value={key}>{design.label}</option>)}
        </select>
        <select aria-label="Sheet" className={select} value={sheet} onChange={(e) => set('sheet', e.target.value)}>
          {PROOF_PAGES.map((label, i) => <option key={label} value={i + 1}>{label}</option>)}
        </select>
        <select aria-label="Condition" className={select} value={fault} onChange={(e) => set('fault', e.target.value)}>
          {Object.entries(PROOF_FAULTS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        <select aria-label="Magnification" className={select} value={zoom} onChange={(e) => set('zoom', e.target.value)}>
          {ZOOMS.map((value) => <option key={value} value={value}>{value * 100}%</option>)}
        </select>
      </div>
      {state.status === 'running' && <p className="text-sm">Creating both PDFs…</p>}
      {state.status === 'failed' && <p className="text-sm text-destructive">{state.message}</p>}
      {state.status === 'ready' && <ProofResults result={state.result} zoom={zoom} sheet={sheet} name={name} />}
      <ProofComposition key={name} design={PROOF_DESIGNS[name]} />
    </section>
  );
}
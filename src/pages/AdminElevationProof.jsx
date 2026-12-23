import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { runtimeEnvironment } from '@/components/adiWriter/evaluationRequestDiagnostic';
import ArtworkReproduction from '@/components/dev/elevationProof/ArtworkReproduction';
import PublicationComparison from '@/components/dev/elevationProof/PublicationComparison';

const VIEWS = { artwork: 'Artwork reproduction', publication: 'Flattened and original' };

/** REPORT-09B. Preview-only comparison of the issued elevation sheets. Stores nothing. */
export default function AdminElevationProof() {
  const [params, setParams] = useSearchParams();
  const view = params.get('view') === 'publication' ? 'publication' : 'artwork';
  const set = (key, value) => setParams((current) => { current.set(key, value); return current; });

  if (runtimeEnvironment().environment === 'production') return <p className="p-8 text-sm">This comparison is available in preview only.</p>;
  return (
    <div className="space-y-6 p-4 pt-16 lg:p-8">
      <h1 className="text-xl">Elevation publication proof</h1>
      <div role="tablist" className="flex gap-6 border-b border-border">
        {Object.entries(VIEWS).map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={view === key} onClick={() => set('view', key)}
            className={`-mb-px border-b-2 pb-2 text-sm ${view === key ? 'border-primary' : 'border-transparent text-muted-foreground'}`}>{label}</button>
        ))}
      </div>
      {view === 'artwork' ? <ArtworkReproduction params={params} set={set} /> : <PublicationComparison params={params} set={set} />}
    </div>
  );
}
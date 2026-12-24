import React from 'react';
import { runtimeEnvironment } from '@/components/adiWriter/evaluationRequestDiagnostic';
import compact from './Compact.pdf?url';
import family from './Family.pdf?url';
import reference from './Reference.pdf?url';

// Synthetic review material only. Never put a project record, issued PDF or customer information here.
const designs = [
  ['Compact', '5.1.2', 'Three seats in one row', compact],
  ['Family', '7.2.4', 'Six seats across two rows', family],
  ['Reference', '9.4.6', 'Eight seats and three overhead pairs', reference],
];

export default function AdminCinemaReviews() {
  if (runtimeEnvironment().environment !== 'preview') return null;
  return <section className="mx-auto max-w-3xl p-6 space-y-6">
    <h1 className="text-2xl">Cinema review drafts</h1>
    <p>24 December 2026 · Three test layouts reconstructed from engineering fixtures.
      These drafts have no saved project snapshot or report registration.</p>
    {designs.map(([name, layout, description, url]) =>
      <div key={name} className="border-t pt-4 space-y-2">
        <h2 className="text-lg font-medium">{name} · {layout}</h2>
        <p>{description}</p>
        <a className="inline-block underline" href={url} target="_blank" rel="noopener noreferrer">Read {name} PDF</a>
        <a className="inline-block ml-6 underline" href={url} download={'Sound-Proof-' + name + '-Review.pdf'}>Download</a>
      </div>)}
  </section>;
}

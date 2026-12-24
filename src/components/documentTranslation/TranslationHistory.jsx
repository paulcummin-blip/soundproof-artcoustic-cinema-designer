import React, { useState } from 'react';
import TranslationPassages from './TranslationPassages';

const when = (value) => new Date(/Z|[+-]\d\d:\d\d$/.test(value) ? value : `${value}Z`).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

/** Every revision, with the exact English it was made from. Read only. */
export default function TranslationHistory({ history, open }) {
  const [viewed, setViewed] = useState(null);
  if (viewed) {
    return (
      <section>
        <button type="button" className="min-h-11 text-sm font-semibold underline" onClick={() => setViewed(null)}>Back to history</button>
        <p className="mb-3 text-sm text-[#625143]">{viewed.status === 'approved' ? 'Approved' : 'Draft'} · {when(viewed.created_date)}</p>
        <TranslationPassages english={viewed.english} sections={viewed.sections} />
      </section>
    );
  }
  return (
    <ul className="divide-y rounded-xl border bg-white">
      {history.map((item) => (
        <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm">
          <span><strong>{item.status === 'approved' ? 'Approved' : 'Draft'}</strong> · {when(item.created_date)}{item.actor_name ? ` · ${item.actor_name}` : ''}{!item.current_english && ' · Earlier English'}</span>
          <button type="button" className="min-h-11 font-semibold underline" onClick={async () => { const revision = await open(item.id); if (revision) setViewed(revision); }}>View</button>
        </li>
      ))}
    </ul>
  );
}
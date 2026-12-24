import React, { useEffect, useState } from 'react';

const PAGE = 40;
const readable = (text) => text.replace(/\[\[\/?\d+\/?\]\]/g, '');

/** The English beside its translation. English is never editable. */
export default function TranslationPassages({ english, sections, problems = {}, edits = {}, onEdit = null, disabled }) {
  const attention = Object.keys(problems);
  const [view, setView] = useState(attention.length ? 'attention' : 'all');
  const [shown, setShown] = useState(PAGE);
  useEffect(() => { if (!attention.length) setView('all'); }, [attention.length]);
  const ids = view === 'attention' ? attention : Object.keys(english);
  const tab = (key, label) => (
    <button type="button" aria-pressed={view === key} onClick={() => { setView(key); setShown(PAGE); }}
      className={`min-h-11 rounded-lg px-4 text-sm font-semibold ${view === key ? 'bg-[#213428] text-white' : 'border bg-white text-[#213428]'}`}>{label}</button>
  );
  return (
    <div>
      {onEdit && attention.length > 0 && <div className="mb-3 flex flex-wrap gap-2">{tab('attention', `Needs attention (${attention.length})`)}{tab('all', 'All wording')}</div>}
      <ul className="divide-y rounded-xl border bg-white">
        {ids.slice(0, shown).map((id) => {
          const value = edits[id] ?? sections[id] ?? '';
          return (
            <li key={id} className="grid gap-3 p-4 md:grid-cols-2">
              <p lang="en-GB" className="whitespace-pre-wrap text-sm leading-relaxed text-[#625143]">{readable(english[id])}</p>
              <div>
                {onEdit ? (
                  <textarea aria-label={`Translation of: ${readable(english[id]).slice(0, 80)}`} value={value} disabled={disabled}
                    rows={Math.min(10, Math.max(1, Math.ceil(value.length / 52)))} onChange={(event) => onEdit(id, event.target.value)}
                    className="w-full rounded-lg border border-[#C9C6BE] p-2.5 text-base leading-relaxed text-[#213428] md:text-sm" />
                ) : <p className="whitespace-pre-wrap text-sm leading-relaxed text-[#213428]">{readable(value)}</p>}
                {onEdit && /\[\[\d/.test(english[id]) && <p className="mt-1 text-xs text-[#625143]">Keep markers such as [[1]] in place. They carry the page's formatting.</p>}
                {problems[id] && !(id in edits) && <p className="mt-1 text-sm text-[#8A3B12]">{problems[id].join(' ')}</p>}
              </div>
            </li>
          );
        })}
      </ul>
      {ids.length > shown && <button type="button" className="mt-3 min-h-11 text-sm font-semibold underline" onClick={() => setShown(shown + PAGE)}>Show more ({ids.length - shown})</button>}
    </div>
  );
}
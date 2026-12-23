import BriefFiles from '../BriefFiles';
import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { choices } from '@/components/projects/ClientBrief';
import { headings } from '../../../../shared/clientBrief.js';
import PreparationNotes from '@/components/projects/create/PreparationNotes';

const field = 'w-full resize-y rounded-lg bg-white border border-[#DCDBD6] p-3 text-sm text-[#1B1A1A] leading-relaxed focus:outline-none focus:ring-1 focus:ring-[#213428]';
const link = 'text-sm text-[#213428] underline underline-offset-4';

/**
 * Project Brief: pasted correspondence → "Create Brief with ADI", or "Write manually",
 * then the editable consolidated Client Brief. Once the brief exists the original
 * correspondence collapses to a single line. It is retained with the project when
 * the project is created, and is never part of the client brief itself.
 */
export default function ProjectBriefSection({
  correspondence, onCorrespondence, summary, onSummary, problem, preparation, onAddSuggestion,
}) {
  const { busy, error, result, prepared, prepare, clearError } = preparation;
  const [manual, setManual] = useState(false);
  const [editing, setEditing] = useState(true);
  const [notesDismissed, setNotesDismissed] = useState(false);
  const hasBrief = prepared || manual || Object.values(summary).some(Boolean);
  const showInput = editing || (!hasBrief && !correspondence.trim());
  const filled = Object.keys(headings).filter((k) => summary[k]);

  const change = (key, value) => onSummary({ ...summary, [key]: value });
  const toggle = (key, item) => {
    const rows = (summary[key] || '').split('\n').filter(Boolean);
    change(key, (rows.includes(item) ? rows.filter((x) => x !== item) : [...rows, item]).join('\n'));
  };

  const run = async () => {
    setNotesDismissed(false);
    if (await prepare()) setEditing(false);
  };

  return (
    <section className="space-y-3" aria-label="Project Brief">
      <div>
        <h3 className="text-base font-semibold text-[#1B1A1A]">Project Brief</h3>
        <p className="text-sm text-[#545953]">
          Paste emails, correspondence, meeting notes or anything you know about this project.
        </p>
      </div>

      {showInput ? (
        <div className="space-y-2">
          <Textarea
            aria-label="Project correspondence"
            rows={9}
            autoComplete="off"
            spellCheck={false}
            className={`${field} min-h-[11rem]`}
            placeholder="Paste one or more emails, notes from a meeting, or describe the project in your own words."
            value={correspondence}
            disabled={busy}
            onChange={(e) => { onCorrespondence(e.target.value); clearError(); }}
          />
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" disabled={!correspondence.trim() || busy} onClick={run}
              style={{ backgroundColor: '#213428', color: '#FFFFFF' }}>
              {busy ? 'Reading…' : hasBrief ? 'Update brief with ADI' : 'Create Brief with ADI'}
            </Button>
            {!hasBrief && (
              <Button type="button" variant="outline" disabled={busy} className="border-[#DCDBD6] text-[#3E4349]"
                onClick={() => { setManual(true); setEditing(false); }}>
                Write manually
              </Button>
            )}
            {hasBrief && correspondence.trim() && (
              <button type="button" className={link} onClick={() => setEditing(false)}>Hide</button>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#DCDBD6] bg-[#faf9f6] px-3 py-2 text-sm">
          <span className="text-[#3E4349]">
            {correspondence.trim()
              ? `Original correspondence kept with the project · ${correspondence.trim().length.toLocaleString('en-GB')} characters`
              : 'No correspondence added'}
          </span>
          <button type="button" className={link} onClick={() => setEditing(true)}>
            {correspondence.trim() ? 'View, edit or add more' : 'Paste correspondence'}
          </button>
        </div>
      )}

      <BriefFiles summary={summary} source={correspondence} disabled={busy}
        onAdd={text=>{change('considerations',[summary.considerations,text].filter(Boolean).join('\n'));setManual(true);setEditing(false);}}/>
      {error && (
        <p role="alert" className="text-sm text-[#8b4025]">
          {error}{' '}
          <button type="button" className={link} onClick={run}>Try again</button>{' '}
          <button type="button" className={link} onClick={() => { setManual(true); setEditing(false); clearError(); }}>Write manually</button>
        </p>
      )}

      <details className="rounded-lg border border-[#deddd6] bg-[#faf9f6] p-3">
        <summary className="cursor-pointer text-sm font-medium">Quick preferences · optional</summary>
        {choices.map(([k, q, list]) => (
          <div key={k} className="mt-3">
            <p className="mb-2 text-sm">{q}</p>
            <div className="flex flex-wrap gap-1.5">
              {list.map((item) => {
                const selected = (summary[k] || '').split('\n').includes(item);
                return (
                  <button type="button" key={item} aria-pressed={selected} onClick={() => toggle(k, item)}
                    className={'rounded-full border px-3 py-1.5 text-xs ' + (selected ? 'border-[#213428] bg-[#213428] text-white' : 'border-[#d6d5cf] bg-white')}>
                    {item}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </details>

      {!notesDismissed && (
        <PreparationNotes result={result} onAddSuggestion={onAddSuggestion} onDismiss={() => setNotesDismissed(true)} />
      )}

      {hasBrief && (
        <div className="space-y-3" aria-label="Client Brief">
          <div>
            <h4 className="text-sm font-semibold text-[#1B1A1A]">Client Brief</h4>
            <p className="text-xs text-[#545953]">
              What the client wants, as you understand it. Edit anything. This is saved with the project and can be used in client proposals.
            </p>
          </div>
          {Object.entries(headings).map(([k, title]) => (
            <label key={k} className="block text-sm font-medium text-[#3E4349]">
              {title}
              <Textarea aria-label={title} className={`${field} mt-1 min-h-[4.5rem] font-normal`}
                rows={Math.min(8, Math.max(2, (summary[k] || '').split('\n').length + Math.floor((summary[k] || '').length / 80)))}
                value={summary[k] || ''} onChange={(e) => change(k, e.target.value)} />
            </label>
          ))}
          {!filled.length && <p className="text-xs text-[#545953]">Optional. Leave empty if you prefer to add this later.</p>}
          {problem && <p role="alert" className="text-sm text-[#8b4025]">{problem}</p>}
        </div>
      )}
    </section>
  );
}
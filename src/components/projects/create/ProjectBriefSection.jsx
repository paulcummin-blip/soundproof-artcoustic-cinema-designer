import BriefFiles from '../BriefFiles';
import React from 'react';

import { Textarea } from '@/components/ui/textarea';
import { choices } from '@/components/projects/ClientBrief';

const field = 'w-full resize-y rounded-lg bg-white border border-[#DCDBD6] p-3 text-sm text-[#1B1A1A] leading-relaxed focus:outline-none focus:ring-1 focus:ring-[#213428]';
export default function ProjectBriefSection({
  files, setFiles, correspondence, onCorrespondence, summary, onSummary,
}) {
  const change = (key, value) => onSummary({ ...summary, [key]: value });
  const toggle = (key, item) => {
    const rows = (summary[key] || '').split('\n').filter(Boolean);
    change(key, (rows.includes(item) ? rows.filter((x) => x !== item) : [...rows, item]).join('\n'));
  };

  return (
    <section className="space-y-3" aria-label="Project Brief">
      <div>
        <h3 className="text-base font-semibold text-[#1B1A1A]">Project Brief</h3>
        <p className="text-sm text-[#545953]">
          Paste an email or add your own notes. We’ll use these alongside any documents and images when you create the project.
        </p>
      </div>

      <Textarea
            aria-label="Project correspondence"
            rows={9}
            autoComplete="off"
            spellCheck={false}
            className={`${field} min-h-[11rem]`}
            placeholder="Paste one or more emails, notes from a meeting, or describe the project in your own words."
            value={correspondence}
            onChange={(e) => onCorrespondence(e.target.value)}
      />

      <BriefFiles files={files} setFiles={setFiles}/>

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

    </section>
  );
}
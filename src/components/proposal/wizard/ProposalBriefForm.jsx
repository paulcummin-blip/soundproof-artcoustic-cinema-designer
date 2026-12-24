import React from 'react';
import { choices } from '@/components/projects/ClientBrief';
import BriefFiles from '@/components/projects/BriefFiles';
import { headings } from '../../../../shared/clientBrief.js';

const field = 'mt-2 block w-full resize-y rounded-lg border border-[#d9d9d2] bg-[#fafaf8] px-4 py-3 text-base leading-relaxed text-[#1b1a1a] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#315340]';
const disclosure = 'rounded-lg border border-[#deddd6] px-4 py-3';
const summaryStyle = 'cursor-pointer text-sm font-bold text-[#213428]';
export default function ProposalBriefForm({ store, input, update, omit, setOmit, busy, problem }) {
  const { record, refresh } = store;
  const { source = '', details = {}, files = [], review = '' } = input;
  const saved = Object.entries(record?.summary || {}).filter(([k,v])=>headings[k] && v);
  const change = (key, value) => update({ details: { ...details, [key]: value } });
  const toggle = (key,item) => {
    const items = (details[key] || '').split('\n').filter(Boolean);
    change(key,(items.includes(item) ? items.filter(t=>t!==item) : [...items,item]).join('\n'));
  };
  return <section className="rounded-xl border border-[#deddd6] bg-white p-5 sm:p-6" aria-labelledby="client-brief-heading">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="client-brief-heading" className="text-xl font-bold text-[#213428]">Client brief</h2>
      <span className="text-sm text-[#686863]">Optional</span>
    </div>
    <fieldset disabled={busy} className="mt-3 min-w-0 space-y-4">
      {!record && !omit && <p role="status">Opening the client brief…</p>}
      {record?.error && !omit && <p role="alert">Couldn’t open the saved brief. <button type="button" className="underline" onClick={refresh}>Try again</button></p>}
      {record && !record.error && !omit && <>
        {!!saved.length && <details className={disclosure}>
          <summary className={summaryStyle}>Saved project brief · included</summary>
          <dl>{saved.map(([k,v])=><div key={k} className="mt-3 text-sm">
            <dt className="font-bold">{headings[k]}</dt><dd className="whitespace-pre-line">{v}</dd>
          </div>)}</dl>
        </details>}
        <label htmlFor="correspondence" className="block text-sm font-semibold">
          {saved.length ? 'Add anything new for this proposal' : 'What matters to your client?'}
          <textarea id="correspondence" rows={4} className={field+' font-normal'} autoComplete="off"
            placeholder="Paste an email or add notes from your conversation." value={source}
            onChange={e=>update({ source:e.target.value })}/>
        </label>
        <p className="text-sm leading-5 text-[#545953]">When you create the proposal, ADI prepares the brief from these notes and files. Your saved project brief stays unchanged.</p>
        {review && <div role="alert" className="rounded-lg bg-[#f7f0e5] p-4 text-sm">
          <strong>Check this detail before continuing</strong>
          <p className="my-2 whitespace-pre-line">{review}</p>
          <p>Unconfirmed details stay out. Add any corrections to the summary below.</p>
          <button type="button" className="mt-2 font-bold underline" onClick={()=>update({ review:'' })}>Continue with the summary below</button>
        </div>}
        <BriefFiles proposal files={files} setFiles={next=>update({ files:typeof next==='function'?next(files):next })} disabled={!!review}/>
        <div className="grid gap-3 sm:grid-cols-2 items-start">
          <details className={disclosure}>
            <summary className={summaryStyle}>Quick preferences</summary>
            {choices.map(([key,q,list])=><div key={key} className="mt-4 text-sm">
              <p className="mb-2">{q}</p>
              <div className="flex flex-wrap gap-2">{list.map(item=>{
                const selected=(details[key]||'').split('\n').includes(item);
                return <button key={item} type="button" aria-pressed={selected} onClick={()=>toggle(key,item)}
                  className={'rounded-full border px-3 py-1.5 '+(selected?'bg-[#213428] text-white':'bg-white')}>{item}</button>;
              })}</div>
            </div>)}
          </details>
          <details key={review?'review':'manual'} open={review ? true : undefined} className={disclosure}>
            <summary className={summaryStyle}>{Object.values(details).some(Boolean)?'Review added details':'Write a summary yourself'}</summary>
            {Object.entries(headings).map(([key,title])=><label key={key} className="mt-4 block text-sm font-medium">{title}
              <textarea rows={2} className={field} value={details[key]||''} onChange={e=>change(key,e.target.value)}/>
            </label>)}
          </details>
        </div>
      </>}
      {(omit || !!saved.length || record?.error || !record || !!source.trim() || files.length>0 || Object.values(details).some(Boolean)) &&
        <label className="flex gap-2 items-center text-sm"><input className="accent-[#213428]" type="checkbox" checked={omit} onChange={e=>setOmit(e.target.checked)}/>Use the design alone for this proposal</label>}
      {problem && !omit && <p role="alert" className="text-sm text-[#873d20]">{problem}</p>}
    </fieldset>
  </section>;
}

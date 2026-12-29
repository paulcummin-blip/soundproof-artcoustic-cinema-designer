import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useDocumentTranslation } from './useDocumentTranslation';
import TranslationHistory from './TranslationHistory';
import TranslationPassages from './TranslationPassages';
import TranslationTerms from './TranslationTerms';

const primary = 'inline-flex min-h-11 items-center justify-center rounded-lg bg-[#213428] px-5 font-bold text-white disabled:opacity-50';
const quiet = 'min-h-11 text-sm font-semibold underline disabled:opacity-50';

export default function TranslationWorkspace({ document, onDirty }) {
  const t = useDocumentTranslation(document);
  const [evidence,setEvidence]=useState('');
  const [running,setRunning]=useState(false);
  const trial=async(inspect)=>{
    setRunning(true);
    try{
      const part=(index,inspect)=>t.call('costTrial',{locale:t.language,passages:t.english,index,inspect});
      const state=await part(0,true);
      const show=r=>r.completed+' of '+r.parts+' parts · '+r.document.calls+' calls · '+r.document.input+' input and '+r.document.output+' output tokens · '+r.document.pence+'p for this document · '+r.combined.pence+'p combined';
      setEvidence(show(state));
      if(inspect||state.completed)return;
      for(let i=0;i<state.parts;i++){
        setEvidence(prev=>prev+' · Testing part '+(i+1));
        const done=await part(i,false);
        setEvidence(prev=>prev+' · '+done.count+' passages · '+done.totalIssues+' issues · '+done.issues.join(' ')+' · '+show(done));
        if(done.completed!==i+1)break;
      }
    }catch(e){setEvidence(prev=>prev+' '+e.message);}finally{setRunning(false)}
  };
  const [edits, setEdits] = useState({});
  const [comparison, setComparison] = useState(null);
  const [panel, setPanel] = useState(null);
  const { state, busy, pdf } = t;
  const current = state?.current;
  const dirty = Object.keys(edits).length > 0;
  const name = t.language && t.languages?.[new Intl.Locale(t.language).language];
  const problems = Object.keys(current?.problems || {}).length;
  const approved = current?.status === 'approved' && !current.terminology_changed;

  useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);
  useEffect(() => { setPanel(null); setEdits({}); setComparison(null); }, [t.language]);

  const edit = (id, text) => setEdits((previous) => {
    const next = { ...previous, [id]: text };
    if (text === current.sections[id]) delete next[id];
    return next;
  });
  const save = async (changes) => { if (await t.save(changes)) setEdits({}); };

  return (
    <div className="space-y-4 text-[#213428]">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm font-semibold">Language
          <select className="mt-1 block min-h-11 min-w-52 rounded-lg border border-[#C9C6BE] bg-white px-3 text-base" value={t.language} disabled={!t.languages || !!busy || dirty} onChange={(event) => t.setLanguage(event.target.value)}>
            <option value="">Choose</option>
            {t.languages && Object.entries(t.languages).map(([code, label]) => {
              const value = t.language && new Intl.Locale(t.language).language === code ? t.language : code;
              return <option key={code} value={value}>{label}</option>;
            })}
          </select>
        </label>
        {state?.history.length > 0 && <button type="button" className={quiet} onClick={() => setPanel(panel === 'history' ? null : 'history')}>{panel === 'history' ? 'Close history' : 'History'}</button>}
        {t.canManageTerms && t.language && <button type="button" className={quiet} onClick={() => setPanel(panel === 'terms' ? null : 'terms')}>{panel === 'terms' ? 'Close terminology' : 'Terminology'}</button>}
      </div>
      {state && !panel && t.canManageTerms && (
        <div className="text-sm text-[#625143]">
          <button type="button" className={quiet} disabled={!!busy} onClick={async()=>setComparison(await t.estimate())}>Check translation costs</button>
          {comparison && <div role="status">
            {comparison.existing && <p>Open this translation · 0p</p>}
            <p>Same wording in a new revision · {comparison.repeat.reused} approved passages reused · estimated {comparison.repeat.estimated_pence}p</p>
            <p>Similar new project · {comparison.similar.standard} standard passages reused · estimated {comparison.similar.estimated_pence}p</p>
            {comparison.cold && <p>Without approved wording · estimated {comparison.cold.estimated_pence}p{comparison.cold.estimated_pence > comparison.cold.limit_pence ? ' · above the 50p limit' : ''}</p>}
            {approved && t.language==='da' && document.projectId==='6b316007e6f92d0fcf94ab4f' && <div>
            <button disabled={running} className={quiet} onClick={()=>trial(true)}>Read QA usage</button> · <button disabled={running} className={quiet} onClick={()=>trial(false)}>Test remaining passages with Astra · 47.5p combined maximum</button>
            <p>{evidence}</p></div>}
            <p>Based on this document and the current glossary. No writing request was sent.</p>
          </div>}
        </div>
      )}
      {t.preferred && !t.language && <p className="text-sm text-[#625143]">Documents cannot be issued in {t.preferred} yet.</p>}
      {busy && <p role="status" className="flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" />{busy}</p>}
      {t.error && <p role="alert" className="rounded-lg bg-[#FFF1E1] p-3 text-sm">{t.error}{!state && t.language && !busy && <button type="button" className="ml-3 font-semibold underline" onClick={t.reload}>Try again</button>}</p>}

      {panel === 'terms' && <TranslationTerms language={t.language} languageName={name} call={t.call} onSaved={t.reload} />}
      {panel === 'history' && state && <TranslationHistory history={state.history} open={t.revision} />}

      {!panel && state && !current && (
        <section className="rounded-xl border bg-white p-5">
          {!state.terminology_approved ? <p className="text-sm">The {name} cinema terminology has not been approved yet.{t.canManageTerms ? ' Open Terminology to approve it.' : ' Please contact Sound Proof.'}</p> : (
            <>
              <p className="text-sm">{state.history.length ? 'The English has changed since the last translation. Create a new one from the current document.' : 'Translate the accepted English document. The English stays exactly as it is.'}</p>
              {state.cost && <div className="mt-3 text-sm" role="status">
                <p>{state.cost.reused} approved passages reused · {state.cost.passages} to translate</p>
                {t.canManageTerms && <p>Estimated remaining API cost {state.cost.estimated_pence}p · 50p per document limit</p>}
                {state.cost.estimated_pence > state.cost.limit_pence && <p>Translation paused before any new charge. This document exceeds the cost limit.</p>}
              </div>}
              <button type="button" className={`${primary} mt-4`} disabled={!!busy || state.cost?.estimated_pence > state.cost?.limit_pence} onClick={t.create}>{state.cost?.passages === 0 ? 'Review translation' : state.pending.length < state.batches ? 'Continue translation' : `Translate into ${name}`}</button>
            </>
          )}
        </section>
      )}

      {!panel && current && (
        <>
          <section className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-white p-4">
            <p className="text-sm">
              {dirty ? `${Object.keys(edits).length} unsaved ${Object.keys(edits).length === 1 ? 'edit' : 'edits'}` : approved ? 'Approved'
                : problems ? `${problems} ${problems === 1 ? 'passage needs' : 'passages need'} attention` : current.terminology_changed ? 'The terminology has changed. Check the wording and approve it again.' : 'Ready to approve'}
            </p>
            <div className="flex flex-wrap items-center gap-4">
              {dirty && <><button type="button" className={quiet} disabled={!!busy} onClick={() => setEdits({})}>Discard</button><button type="button" className={primary} disabled={!!busy} onClick={() => save(edits)}>Save edits</button></>}
              {!dirty && problems > 0 && <button type="button" className={quiet} disabled={!!busy} onClick={() => save({})}>Check again</button>}
              {!dirty && !approved && <button type="button" className={primary} disabled={!!busy || problems > 0} onClick={t.approve}>Approve translation</button>}
              {!dirty && approved && !pdf && <button type="button" className={primary} disabled={!!busy} onClick={t.createPdf}>Create {name} PDF</button>}
              {!dirty && pdf && <a className={quiet} style={{ lineHeight: '2.75rem' }} href={pdf.url} target="_blank" rel="noopener noreferrer">Open PDF</a>}
              {!dirty && pdf && <button type="button" className={primary} disabled={!!busy || pdf.saved} onClick={t.savePdf}>{pdf.saved ? 'Saved to Project Library' : 'Save to Project Library'}</button>}
            </div>
          </section>
          {pdf && !pdf.saved && <p className="text-sm text-[#625143]">Open the PDF and check every page before saving. Words inside photographs and pictures stay in English.</p>}
          <TranslationPassages english={t.english} sections={current.sections} problems={current.problems} edits={edits} onEdit={edit} disabled={!!busy} />
        </>
      )}
    </div>
  );
}
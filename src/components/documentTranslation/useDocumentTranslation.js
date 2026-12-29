import { useCallback, useEffect, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { storeIssuedDocument } from '@/components/library/issuedDocument/recordIssuedExport';
import { captureTranslation, cloneEnglish, composeTranslation, readEnglish, translatedDocumentType } from './translatedComposition';

// Paid parts share one document budget. Settle each one before quoting the next.
const AT_ONCE = 1;
const DOCUMENT_NAME = { technical: 'Technical Report', proposal: 'Client Proposal' };

/**
 * ADI-INT-02. One document's translation in one language. Every rule is the server's: this
 * hook reads the English from the page, asks, and shows the answer.
 *
 * @param {Object} document  { type, projectId, versionId, proposalId, accountId, photoLayout,
 *   verify, filename(), resolveSource() }
 */
export function useDocumentTranslation(document) {
  const { user } = useAuth();
  const { type, projectId, versionId, proposalId, photoLayout } = document;
  const [languages, setLanguages] = useState(null);
  const [language, setLanguage] = useState('');
  const [preferred, setPreferred] = useState(null);
  const [state, setState] = useState(null);
  const [english, setEnglish] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [pdf, setPdf] = useState(null);
  const live = useRef(0);

  const call = useCallback(async (action, payload = {}) => {
    try {
      const { data } = await base44.functions.invoke('documentTranslation', {
        action, type, project_id: projectId, version_id: versionId, proposal_id: proposalId, ...payload,
      });
      if (data?.error) throw new Error(data.error);
      return data;
    } catch (failure) {
      throw new Error(failure?.response?.data?.error || failure?.data?.error || failure?.message || 'The translation service is unavailable.');
    }
  }, [type, projectId, versionId, proposalId]);

  /** One action at a time. A result for a language no longer shown is dropped. */
  const run = useCallback(async (label, task) => {
    const visit = live.current;
    const current = () => visit === live.current;
    setBusy(label);
    setError('');
    try { return await task(current); }
    catch (failure) { if (current()) setError(failure.message); return null; }
    finally { if (current()) setBusy(''); }
  }, []);

  useEffect(() => {
    Promise.all([call('languages'),
      base44.functions.invoke('adiInternational', { action: 'read', projectId }).then(({ data }) => data?.effective?.[type]).catch(() => null),
    ]).then(([answer, wanted]) => {
      setLanguages(answer.languages);
      if (!wanted || wanted === 'en-GB') return;
      const base = new Intl.Locale(wanted).language;
      if (answer.languages[base]) setLanguage(wanted);
      else setPreferred(new Intl.DisplayNames(['en'], { type: 'language' }).of(wanted));
    }).catch((failure) => setError(failure.message));
  }, [call, projectId, type]);

  const forgetPdf = useCallback(() => setPdf((previous) => { if (previous) URL.revokeObjectURL(previous.url); return null; }), []);
  useEffect(() => forgetPdf, [forgetPdf]);

  const open = useCallback(() => run('Reading the English document…', async (current) => {
    const passages = await readEnglish(type, { photoLayout });
    const next = await call('open', { locale: language, passages });
    if (current()) { setEnglish(passages); setState(next); }
  }), [run, call, type, photoLayout, language]);

  useEffect(() => {
    live.current += 1;
    setState(null);
    setEnglish(null);
    setBusy('');
    forgetPdf();
    if (language) open();
    return () => { live.current += 1; };
  }, [language, open, forgetPdf]);

  const send = (action, payload) => call(action, { locale: language, passages: english, plan: state?.plan, ...payload });

  const create = () => run('Translating…', async (current) => {
    let nextPlan=state;
    try {
      while(current() && !nextPlan.current && nextPlan.cost?.library?.passages>0){
        const count=nextPlan.cost.library.passages;
        setBusy('Preparing standard wording…');
        await send('prepare_language',{plan:nextPlan.plan});
        nextPlan=await send('open');
        if(current())setState(nextPlan);
        if(nextPlan.cost?.library?.passages>=count)throw Error('Standard wording could not be updated. Reopen the document.');
      }
    }catch(error){
      const refreshed=await send('open');
      if(current())setState(refreshed);
      throw error;
    }
    if(!current()||nextPlan.current)return;
    const waiting = [...nextPlan.pending];
    let done = nextPlan.batches - waiting.length;
    let failure = null;
    const show = () => { if (current()) setBusy(`Translating… ${done} of ${nextPlan.batches} parts`); };
    show();
    await Promise.all(Array.from({ length: AT_ONCE }, async () => {
      while (waiting.length && !failure && current()) {
        const batch = waiting.shift();
        try { await send('translate', { batch,plan:nextPlan.plan }); done += 1; show(); } catch (problem) { failure = problem; }
      }
    }));
    const next = await send(failure ? 'open' : 'assemble',{plan:nextPlan.plan});
    if (current()) setState(next);
    if (failure) throw failure;
  });

  const change = (label, action, payload) => run(label, async (current) => {
    const request = () => send(action, { revision_id: state.current.id, ...payload });
    let next = await request();
    while(current() && action==='refresh_library' && Number.isInteger(next.refresh_remaining)){
      const remaining=next.refresh_remaining;
      next=await request();
      if(next.refresh_remaining>=remaining)throw Error('Reopen the translation to check progress.');
    }
    if (current()) { setState(next); forgetPdf(); }
    return next;
  });

  const createPdf = () => run('Preparing the translated pages…', async (current) => {
    document.verify?.();
    const page = cloneEnglish(type, { photoLayout });
    const authorised = await send('export');
    const snapshot = await composeTranslation({ type, english: page, authorised });
    const artifact = await captureTranslation(snapshot, ({ message }) => { if (current() && message) setBusy(message); });
    const name = await document.filename();
    if (current()) {
      setPdf({ artifact, snapshot, authorised, saved: false, url: URL.createObjectURL(artifact.blob),
        filename: `${name.replace(/\.pdf$/i, '')} (${languages[new Intl.Locale(language).language]}).pdf` });
    }
  });

  const savePdf = () => run('Saving to the Project Library…', async (current) => {
    const { authorised, artifact, snapshot, filename } = pdf;
    await storeIssuedDocument({
      identity: {
        projectId, accountId: document.accountId, documentType: translatedDocumentType(type), filename,
        title: `${DOCUMENT_NAME[type]} (${languages[new Intl.Locale(language).language]})`,
        exportedBy: user?.full_name || user?.email || null,
        // The English and its approval are confirmed again at the moment of storage.
        resolveSource: async () => {
          const [now, source] = await Promise.all([send('export', { passages: await readEnglish(type, { photoLayout }) }), document.resolveSource()]);
          if (now.revision_id !== authorised.revision_id || source.sourceStatusAtExport !== 'current') throw new Error('The English document changed. Create the translated PDF again.');
          return { ...source, sourceRecordId: authorised.revision_id,
            translation: { locale: language, document_id: type === 'proposal' ? proposalId : source.sourceRecordId, master_revision: authorised.master_revision } };
        },
      },
      snapshot: { ...snapshot, compositionInventory: snapshot.compositionInventory || [], reviewedPdf: artifact },
    });
    if (current()) setPdf((previous) => previous && { ...previous, saved: true });
  });

  return {
    languages, language, setLanguage, preferred, state, english, busy, error, pdf, create, createPdf, savePdf, call,
    save: (changes) => change('Checking your edits…', 'edit', { changes }),
    approve: () => change('Approving…', 'approve'),
    estimate: () => run('Checking costs…', () => send('estimate')),
    revision: (id) => run('Opening…', () => send('revision', { revision_id: id })),
    library:()=>send('library'),
    amend:async payload=>{await send('amend_library',payload);forgetPdf();await open()},
    refreshLibrary:()=>change('Refreshing standard wording…','refresh_library',{}),
    reload: open,
    canManageTerms: user?.role === 'admin',
  };
}
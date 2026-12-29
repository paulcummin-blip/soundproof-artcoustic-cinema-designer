import React, { useEffect, useState } from 'react';

/** Master administrators only. Each save is a new approved revision; earlier ones are kept. */
export default function TranslationTerms({ language, languageName, call, onSaved }) {
  const [rows, setRows] = useState(null);
  const [approved, setApproved] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    setRows(null);
    setMessage('');
    call('terms', { locale: language }).then((answer) => {
      if (live) { setRows(Object.entries(answer.terms)); setApproved(answer.approved); }
    }).catch((failure) => { if (live) setMessage(failure.message); });
    return () => { live = false; };
  }, [call, language]);
  const set = (index, column, value) => setRows(rows.map((row, at) => (at === index ? row.map((cell, position) => (position === column ? value : cell)) : row)));
  const save = async () => {
    setBusy(true);
    setMessage('');
    try {
      await call('save_terms', { locale: language, terms: Object.fromEntries(rows) });
      setApproved(true);
      setMessage('Terminology approved.');
      onSaved();
    } catch (failure) { setMessage(failure.message); }
    finally { setBusy(false); }
  };
  const input = 'min-h-11 w-full rounded-lg border border-[#C9C6BE] px-3 text-base md:text-sm';
  return (
    <section className="rounded-xl border bg-white p-4">
      <h3 className="font-bold">{languageName} terminology</h3>
      <p className="mt-1 text-sm text-[#625143]">{approved ? 'Approved terms are used in every translation. Changing them means approving existing translations again.' : 'Sound Proof uses these built-in terms automatically. Save changes here if needed.'}</p>
      {rows && (
        <div className="mt-3 space-y-2">
          {rows.map(([english, translation], index) => (
            <div key={index} className="grid grid-cols-2 gap-2">
              <input aria-label="English term" className={input} value={english} onChange={(event) => set(index, 0, event.target.value)} />
              <input aria-label={`${languageName} for ${english}`} className={input} value={translation} onChange={(event) => set(index, 1, event.target.value)} />
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-4 pt-1">
            <button type="button" disabled={busy} onClick={save} className="min-h-11 rounded-lg bg-[#213428] px-5 font-bold text-white disabled:opacity-50">Save terminology</button>
            <button type="button" className="min-h-11 text-sm font-semibold underline" onClick={() => setRows([...rows, ['', '']])}>Add term</button>
          </div>
        </div>
      )}
      {message && <p role="status" className="mt-2 text-sm">{message}</p>}
    </section>
  );
}
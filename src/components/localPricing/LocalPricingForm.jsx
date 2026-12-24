import React, { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { callLocalPricing, fileProblem } from './localPricingClient';

const FIELD = 'mt-1 w-full min-h-11 rounded-lg border border-[#C7C5BE] bg-white px-3 py-2 text-base font-normal text-[#213428]';
const LABEL = 'block text-sm font-bold';

export default function LocalPricingForm({ onSending, onSent }) {
  const [form, setForm] = useState(null);
  const [territories, setTerritories] = useState([]);
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // A file already stored is reused when the request is sent again.
  const stored = useRef(null);
  const sending = useRef(false);

  useEffect(() => {
    let current = true;
    setError('');
    callLocalPricing('options').then((d) => {
      if (current) { setTerritories(d.territories); setForm({ ...d.prefill, message: '' }); }
    }).catch((e) => current && setError(e.message));
    return () => { current = false; };
  }, [attempt]);

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const currencyOf = (code) => territories.find((t) => t.code === code)?.currency || '';
  // The currency follows the territory until the sender chooses their own.
  const chooseTerritory = (code) => set({ territory: code, ...(!form.currency || form.currency === currencyOf(form.territory) ? { currency: currencyOf(code) } : {}) });
  const chooseFile = (e) => {
    const picked = e.target.files?.[0] || null;
    const problem = picked ? fileProblem(picked) : '';
    setError(problem);
    if (problem) e.target.value = '';
    setFile(problem ? null : picked);
  };

  const submit = async (e) => {
    e.preventDefault();
    if (sending.current) return;
    sending.current = true;
    setBusy(true); onSending(true); setError('');
    try {
      if (file && stored.current?.file !== file) {
        const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file })
          .catch(() => { throw new Error('The attachment could not be uploaded. Try again.'); });
        stored.current = { file, file_uri };
      }
      await callLocalPricing('submit', { ...form, attachment: file ? { file_uri: stored.current.file_uri, file_name: file.name } : null });
      onSent();
    } catch (failure) { setError(failure.message); } finally {
      sending.current = false; setBusy(false); onSending(false);
    }
  };

  if (!form) {
    return error
      ? <div><p role="alert" className="text-red-800">{error}</p><button type="button" className="mt-3 min-h-11 font-bold underline" onClick={() => setAttempt(attempt + 1)}>Try again</button></div>
      : <Loader2 className="my-8 h-6 w-6 animate-spin justify-self-center text-[#213428]" aria-label="Loading" />;
  }

  return (
    <form onSubmit={submit} className="min-w-0">
      <fieldset disabled={busy} className="grid min-w-0 gap-4 sm:grid-cols-2">
        <label className={`${LABEL} sm:col-span-2`}>Distributor or company
          <input className={FIELD} required maxLength={160} autoComplete="organization" value={form.company_name} onChange={(e) => set({ company_name: e.target.value })} />
        </label>
        <label className={LABEL}>Territory
          <select className={FIELD} required value={form.territory} onChange={(e) => chooseTerritory(e.target.value)}>
            <option value="">Choose</option>
            {territories.map((t) => <option key={t.code} value={t.code}>{t.label}</option>)}
          </select>
        </label>
        <label className={LABEL}>Currency
          <input className={FIELD} required minLength={3} maxLength={3} pattern="[A-Za-z]{3}" title="Three-letter currency code, for example EUR" autoCapitalize="characters" value={form.currency} onChange={(e) => set({ currency: e.target.value.toUpperCase() })} />
        </label>
        <label className={LABEL}>Contact name
          <input className={FIELD} required maxLength={120} autoComplete="name" value={form.contact_name} onChange={(e) => set({ contact_name: e.target.value })} />
        </label>
        <label className={LABEL}>Email
          <input className={FIELD} type="email" required maxLength={200} autoComplete="email" value={form.email} onChange={(e) => set({ email: e.target.value })} />
        </label>
        <label className={`${LABEL} min-w-0 sm:col-span-2`}>Price list (optional)
          <input className={FIELD} type="file" accept=".xlsx,.csv,.pdf" onChange={chooseFile} />
          <span className="mt-1 block text-xs font-normal text-[#625143]">XLSX, CSV or PDF, up to 10 MB. Stored privately.</span>
        </label>
        <label className={`${LABEL} sm:col-span-2`}>Additional information (optional)
          <textarea className={FIELD} rows={3} maxLength={4000} value={form.message} onChange={(e) => set({ message: e.target.value })} />
        </label>
      </fieldset>
      {error && <p role="alert" className="mt-3 text-sm text-red-800">{error}</p>}
      <button type="submit" disabled={busy} className="mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#213428] px-5 py-3 font-bold text-white disabled:opacity-60 sm:w-auto">
        {busy && <Loader2 className="h-4 w-4 animate-spin" />}Send to Sound Proof
      </button>
    </form>
  );
}
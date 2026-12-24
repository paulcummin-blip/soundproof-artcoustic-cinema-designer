import React, { useState } from 'react';
import { headingIndex, readPriceFile, rowsFrom } from './readPriceFile';
import PriceFileColumns from './PriceFileColumns';
import { CARD, FIELD, PRIMARY } from './priceListStyles';

const EMPTY = { distributor: '', territory: '', currency: '', tax: '', label: '', rate: '', retail: false };

/** States the terms of a list and reads its file. Nothing is assumed: every term is chosen. */
export default function PriceListImport({ distributors, busy, onImport }) {
  const [form, setForm] = useState(EMPTY);
  const [file, setFile] = useState(null);
  const [columns, setColumns] = useState({ name: '', price: '', currency: '' });
  const [error, setError] = useState('');
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const choose = async (picked) => {
    setError(''); setFile(null); setColumns({ name: '', price: '', currency: '' });
    if (!picked) return;
    try {
      const sheets = await readPriceFile(picked);
      if (!sheets.length) throw new Error('empty');
      setFile({ name: picked.name, sheets, sheet: 0, heading: headingIndex(sheets[0].lines) });
    } catch { setError('That file could not be read. Use an Excel or CSV file.'); }
  };

  const lines = file?.sheets[file.sheet].lines || [];
  const rows = file && columns.name !== '' && columns.price !== '' ? rowsFrom(lines, file.heading, columns) : [];
  const taxed = form.tax === 'exclusive' || form.tax === 'inclusive';
  const ready = form.territory && form.currency && form.tax && (!taxed || (form.label && form.rate)) && form.retail && rows.length > 0;

  const submit = () => onImport({
    distributor_account_id: form.distributor || null, source_name: file.name, rows,
    terms: { territory: form.territory, currency: form.currency, pricing_basis: 'retail', tax_treatment: form.tax,
      ...(taxed ? { tax_label: form.label, tax_rate_percent: form.rate } : {}) },
  });

  return (
    <section className={CARD}>
      <h2 className="text-base font-bold">Import a price list</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-sm font-medium">Supplied by
          <select className={FIELD} value={form.distributor} onChange={(e) => set({ distributor: e.target.value })}>
            <option value="">Sound Proof (dealers without a distributor)</option>
            {distributors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium">Territory code
          <input className={FIELD} maxLength={2} placeholder="IN" value={form.territory} onChange={(e) => set({ territory: e.target.value.toUpperCase() })} />
        </label>
        <label className="text-sm font-medium">Currency code
          <input className={FIELD} maxLength={3} placeholder="INR" value={form.currency} onChange={(e) => set({ currency: e.target.value.toUpperCase() })} />
        </label>
        <label className="text-sm font-medium">Tax
          <select className={FIELD} value={form.tax} onChange={(e) => set({ tax: e.target.value })}>
            <option value="">Choose</option>
            <option value="exclusive">Prices are before tax</option>
            <option value="inclusive">Prices include tax</option>
            <option value="not_added">Before tax, no tax shown</option>
          </select>
        </label>
        {taxed && (
          <>
            <label className="text-sm font-medium">Tax name
              <select className={FIELD} value={form.label} onChange={(e) => set({ label: e.target.value })}>
                <option value="">Choose</option><option>VAT</option><option>GST</option><option>Tax</option>
              </select>
            </label>
            <label className="text-sm font-medium">Tax rate %
              <input className={FIELD} inputMode="decimal" value={form.rate} onChange={(e) => set({ rate: e.target.value })} />
            </label>
          </>
        )}
        <label className="text-sm font-medium">Excel or CSV file
          <input className={FIELD} type="file" accept=".xlsx,.xls,.csv" onChange={(e) => choose(e.target.files?.[0])} />
        </label>
      </div>
      {file && <PriceFileColumns file={file} setFile={setFile} columns={columns} setColumns={setColumns} />}
      <label className="mt-4 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={form.retail} onChange={(e) => set({ retail: e.target.checked })} />
        These are retail prices, not trade or cost prices
      </label>
      {error && <p className="mt-3 text-sm text-red-800">{error}</p>}
      <div className="mt-4 flex items-center gap-3">
        <button type="button" className={PRIMARY} disabled={!ready || busy} onClick={submit}>Import for review</button>
        {rows.length > 0 && <span className="text-sm text-[#625143]">{rows.length} rows found</span>}
      </div>
    </section>
  );
}
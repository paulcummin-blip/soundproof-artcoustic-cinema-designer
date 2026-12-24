import React from 'react';
import { headingIndex } from './readPriceFile';
import { FIELD } from './priceListStyles';

/** Which columns hold the name and the retail price. The columns are never guessed. */
export default function PriceFileColumns({ file, setFile, columns, setColumns }) {
  const { lines } = file.sheets[file.sheet];
  const headings = lines[file.heading]?.cells || [];
  const width = Math.max(...lines.map((l) => l.cells.length));
  const options = Array.from({ length: width }, (_, i) => <option key={i} value={i}>{String(headings[i] || '').trim() || `Column ${i + 1}`}</option>);
  const reset = (patch) => { setFile({ ...file, ...patch }); setColumns({ name: '', price: '', currency: '' }); };
  const column = (key, label, empty) => (
    <label className="text-sm font-medium">{label}
      <select className={FIELD} value={columns[key]} onChange={(e) => setColumns({ ...columns, [key]: e.target.value === '' ? '' : Number(e.target.value) })}>
        <option value="">{empty}</option>{options}
      </select>
    </label>
  );
  return (
    <div className="mt-4 grid gap-4 rounded-lg bg-[#F8F8F7] p-4 sm:grid-cols-2 lg:grid-cols-5">
      {file.sheets.length > 1 && (
        <label className="text-sm font-medium">Sheet
          <select className={FIELD} value={file.sheet} onChange={(e) => reset({ sheet: Number(e.target.value), heading: headingIndex(file.sheets[Number(e.target.value)].lines) })}>
            {file.sheets.map((s, i) => <option key={s.name} value={i}>{s.name}</option>)}
          </select>
        </label>
      )}
      <label className="text-sm font-medium">Headings are on row
        <select className={FIELD} value={file.heading} onChange={(e) => reset({ heading: Number(e.target.value) })}>
          {lines.slice(0, 30).map((l, i) => <option key={l.row} value={i}>{l.row}</option>)}
        </select>
      </label>
      {column('name', 'Product name', 'Choose')}
      {column('price', 'Retail price', 'Choose')}
      {column('currency', 'Currency', 'Not in file')}
    </div>
  );
}
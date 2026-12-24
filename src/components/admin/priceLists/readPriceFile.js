// Reads a price file in the browser. Text files are kept as text, so an unclear figure
// such as "1.234" reaches the server's checks instead of being guessed by the parser.
export async function readPriceFile(file) {
  const XLSX = await import('xlsx');
  const isText = /\.(csv|txt)$/i.test(file.name);
  const book = isText
    ? XLSX.read(await file.text(), { type: 'string', raw: true })
    : XLSX.read(await file.arrayBuffer(), { type: 'array' });
  return book.SheetNames.map((name) => {
    const sheet = book.Sheets[name];
    const firstRow = sheet['!ref'] ? XLSX.utils.decode_range(sheet['!ref']).s.r : 0;
    const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: '', blankrows: true });
    return { name, lines: matrix.map((cells, i) => ({ row: firstRow + i + 1, cells })) };
  }).filter((sheet) => sheet.lines.length);
}

const filled = (value) => String(value ?? '').trim() !== '';

/** The first line with at least two filled cells is offered as the headings. */
export const headingIndex = (lines) => Math.max(0, lines.findIndex((l) => l.cells.filter(filled).length >= 2));

export function rowsFrom(lines, heading, { name, price, currency }) {
  return lines.slice(heading + 1)
    .map(({ row, cells }) => ({ row, name: String(cells[name] ?? '').trim(), price: cells[price] ?? '', currency: currency === '' ? '' : String(cells[currency] ?? '').trim() }))
    .filter((r) => filled(r.name) || filled(r.price));
}
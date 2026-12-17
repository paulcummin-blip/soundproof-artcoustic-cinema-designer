/**
 * libraryFormat.js
 * ----------------
 * One date format for every Project Library row, so a generated date and an
 * export date read the same way everywhere on the page.
 */

/** "04 Oct 2026", or null when there is no readable date. */
export function formatLibraryDate(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

const pad2 = (n) => String(n).padStart(2, '0');

/**
 * The compact document timestamp: "15/12/26 · 16:42" — DD/MM/YY, 24-hour time,
 * in the viewer's local timezone. Null when there is no readable date.
 */
export function formatLibraryDateTime(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return `${pad2(date.getDate())}/${pad2(date.getMonth() + 1)}/${pad2(date.getFullYear() % 100)} · ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

/**
 * When an issued document was created: its own issuance time, set once when it
 * was stored. Opening or downloading never writes it, so a document's place in
 * the list never moves.
 */
export function documentCreatedAt(record) {
  return record?.exported_at || record?.created_date || null;
}

function timeOf(value) {
  const t = value ? new Date(value).getTime() : NaN;
  return Number.isNaN(t) ? 0 : t;
}

/** Newest-first comparator over issued documents (entries or bare records). */
export function compareNewestFirst(a, b) {
  const recordA = a?.record || a;
  const recordB = b?.record || b;
  const diff = timeOf(documentCreatedAt(recordB)) - timeOf(documentCreatedAt(recordA));
  if (diff !== 0) return diff;
  return String(recordB?.id || '').localeCompare(String(recordA?.id || ''));
}

/** A copy of the entries, newest first. */
export function sortNewestFirst(entries = []) {
  return [...(Array.isArray(entries) ? entries : [])].sort(compareNewestFirst);
}
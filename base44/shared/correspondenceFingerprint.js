/**
 * correspondenceFingerprint.js (shared) — BRIEF-02A
 * -------------------------------------------------
 * A short, deterministic identity for a piece of original correspondence, so the
 * dealer's browser can confirm that a "saved" response belongs to the exact text it
 * submitted, and not to some other correspondence already held for the project.
 *
 * Not security-sensitive: it only distinguishes one submitted text from another.
 * Identical copy lives in /shared (the frontend cannot import from /base44); a test
 * asserts the two files are byte-identical.
 */

/** Correspondence as stored: line endings made plain, edges trimmed. */
export function normaliseCorrespondenceText(value) {
  return typeof value === 'string' ? value.replace(/\r\n?/g, '\n').trim() : '';
}

/** Two independent 32-bit FNV-1a passes plus the length: 'v1-<len>-<hex16>'. */
export function correspondenceFingerprint(value) {
  const text = normaliseCorrespondenceText(value);
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ (c + i), 0x811c9dc5) >>> 0;
  }
  const hex = (n) => n.toString(16).padStart(8, '0');
  return `v1-${text.length}-${hex(a)}${hex(b)}`;
}
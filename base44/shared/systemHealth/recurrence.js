/**
 * The one recurrence rule shared by alerting and Guardian: what makes two
 * failures the same, and when repetition is material. Pure: no SDK, no writes.
 */

/** Operation labels that name a place in the browser, not an action. Alone they
 *  say nothing about whether two failures are the same. */
const GENERIC_OPERATIONS = new Set(['async-action', 'browser', 'foreground-ui', 'page-content', 'application-root', 'client_request', 'unknown']);

/** Symptoms a dealer's own device or connection can produce. The same symptom at
 *  two dealers is not evidence of one common failure. */
const LOCAL_CODES = new Set(['UI_UNRESPONSIVE', 'DATA_REQUEST_STALLED', 'PROJECT_LOAD_STALLED', 'OPERATION_STALLED']);

/** At and above this many matching occurrences within the window, a failure is material. */
export const FREQUENT = 3;
export const RECURRENCE_WINDOW_MS = 7 * 86400000;

function detailKey(occ) {
  const stage = occ.error_code === 'OPERATION_STALLED'
    ? String(occ.diagnostic_summary || '').match(/at stage "([^"]{1,80})"/)?.[1]
    : null;
  // Event context is useful for diagnosis but is never a causal signature.
  if (occ.error_code === 'DRAFT_REJECTED' && /\binvented_benefit\b/.test(occ.diagnostic_summary||'')) return 'invented_benefit';
  const text = String(occ.error_detail || stage || '').split(' [Browser context ·')[0];
  if (/^Rejected without an error object/.test(text)) return '';
  return text.toLowerCase().replace(/[0-9a-f]{8,}/g, '#').replace(/\d+/g, '#').replace(/\s+/g, ' ').trim().slice(0, 120);
}

/** Identity of a failure, or null when the record is too generic to compare. */
export function failureSignature(occ, rule) {
  const generic = GENERIC_OPERATIONS.has(occ.operation || 'unknown');
  const detail = detailKey(occ);
  if (generic && !detail) return null;
  const lostResponse = !occ.http_status && /network error|err_network/i.test(occ.error_detail || '');
  return JSON.stringify([
    occ.runtime_environment, occ.component, occ.operation, occ.error_code, occ.http_status || 0, rule, detail,
    generic ? occ.page_path || '' : '',
    lostResponse || LOCAL_CODES.has(occ.error_code) ? occ.account_id || '' : '',
  ]);
}

/** How many of a group's rows match this occurrence inside the window. */
export function matchingRecurrences(current, rows, now = Date.now(), since = null) {
  const signature = failureSignature(current, '');
  if (!signature) return 1;
  const from = Math.max(now - RECURRENCE_WINDOW_MS, since ? Date.parse(since) : 0);
  const earlier = rows.filter((row) => row.occurrence_id !== current.occurrence_id &&
    Date.parse(row.timestamp) >= from && failureSignature(row, '') === signature);
  return earlier.length + 1;
}
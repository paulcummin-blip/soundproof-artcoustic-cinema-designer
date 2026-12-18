/**
 * projectCorrespondence.js (shared) — BRIEF-02
 * ---------------------------------------------
 * The ORIGINAL CORRESPONDENCE retained against a project.
 *
 * It is kept in its own project-linked record (ProjectCorrespondence), never on
 * Project, ProjectVersion, engineering data or any list response, so a long email
 * chain is read only when the project team asks for it. The record is
 * service-only: the sole door to it is the manageClientBrief function, which
 * applies the same project and account access it applies to the approved brief.
 *
 * Original correspondence is never an input to the Technical Report, the Client
 * Proposal or the proposal writer. The approved Client Brief is.
 *
 * Pure: no React, no SDK. Callers pass the entity handle.
 */

import { correspondenceFingerprint } from './correspondenceFingerprint.js';

/** Longest correspondence a project retains, in characters. */
export const CORRESPONDENCE_LIMIT = 60000;
/** Longest Installer's Comments text, in characters. */
export const INSTALLER_COMMENTS_LIMIT = 5000;

export const CORRESPONDENCE_KIND = Object.freeze({ INITIAL: 'initial' });

const rowsOf = (result) => (Array.isArray(result) ? result : result?.items || []);

/** Correspondence as stored: line endings made plain, edges trimmed. Never summarised or cut. */
export function normaliseCorrespondence(value) {
  return typeof value === 'string' ? value.replace(/\r\n?/g, '\n').trim() : '';
}

/**
 * Store the project's initial correspondence once. Safe to call again for the
 * same project: an existing initial record holding THE SAME text is kept, so a
 * replayed or retried creation never writes a second copy.
 *
 * An existing initial record holding DIFFERENT text is never treated as proof that
 * this submission was saved: the call reports `MISMATCH` and writes nothing.
 *
 * @returns {Promise<{saved: boolean, created?: boolean, id?: string, fingerprint?: string,
 *   character_count?: number, reason?: string}>}
 */
export async function ensureInitialCorrespondence(entity, { projectId, accountId, text, createdByName = null } = {}) {
  const clean = normaliseCorrespondence(text);
  if (!clean) return { saved: true, created: false, reason: 'NONE' };
  if (clean.length > CORRESPONDENCE_LIMIT) return { saved: false, reason: 'LENGTH' };
  if (!projectId || !accountId) return { saved: false, reason: 'SCOPE' };

  const fingerprint = correspondenceFingerprint(clean);
  const scope = { project_id: projectId, account_id: accountId, kind: CORRESPONDENCE_KIND.INITIAL };
  const verdict = (row, created) => (normaliseCorrespondence(row.text) === clean
    ? { saved: true, created, id: row.id, fingerprint, character_count: clean.length }
    : { saved: false, reason: 'MISMATCH' });

  const existing = rowsOf(await entity.filter(scope, { limit: 1 }));
  if (existing[0]) return verdict(existing[0], false);

  const record = await entity.create({
    ...scope,
    text: clean,
    character_count: clean.length,
    created_by_name: createdByName,
  });
  if (!record?.id) return { saved: false, reason: 'WRITE' };

  // Two overlapping requests can both pass the check above. The earliest record is the
  // project's one initial record; a later duplicate is removed and the earliest judged.
  const all = rowsOf(await entity.filter(scope, { limit: 10 }));
  if (all.length > 1) {
    const ordered = [...all].sort((x, y) => String(x.created_date || '').localeCompare(String(y.created_date || ''))
      || String(x.id).localeCompare(String(y.id)));
    if (ordered[0].id !== record.id) {
      if (typeof entity.delete === 'function') await entity.delete(record.id);
      return verdict(ordered[0], false);
    }
  }
  return verdict(record, true);
}

/**
 * The answer to "complete this project's original correspondence". `http` and `body`
 * are what the backend returns; the browser accepts `saved` only when the returned
 * fingerprint matches the text it submitted.
 */
export async function storeCorrespondenceResponse(entity, args) {
  const result = await ensureInitialCorrespondence(entity, args);
  if (result.saved) {
    return { http: 200, body: { saved: true, character_count: result.character_count ?? 0, fingerprint: result.fingerprint ?? null } };
  }
  if (result.reason === 'MISMATCH') return { http: 409, body: { code: 'CORRESPONDENCE_MISMATCH' } };
  if (result.reason === 'LENGTH' || result.reason === 'SCOPE') return { http: 400, body: { code: 'INVALID' } };
  return { http: 503, body: { code: 'BRIEF_UNAVAILABLE' } };
}

/**
 * Adds the correspondence outcome to a successful project-creation response.
 * A failure here never undoes the project: the response says the correspondence is
 * still to be stored (`correspondence_saved: false`) and carries no fingerprint.
 */
export async function attachCorrespondenceOutcome(entity, payload, { text, fallbackAccountId = null, createdByName = null } = {}) {
  const clean = normaliseCorrespondence(text);
  if (!clean || !payload?.project?.id) return payload;
  try {
    const stored = await ensureInitialCorrespondence(entity, {
      projectId: payload.project.id,
      accountId: payload.project.account_id || fallbackAccountId,
      text: clean,
      createdByName,
    });
    return stored.saved === true
      ? { ...payload, correspondence_saved: true, correspondence_fingerprint: stored.fingerprint }
      : { ...payload, correspondence_saved: false };
  } catch {
    return { ...payload, correspondence_saved: false };
  }
}

/**
 * BRIEF-02C.1. Whether a save of Installer's Comments may be written, judged against the
 * project's stored text and the text the dealer's edit started from (`expected`).
 *  - ALREADY_SAVED: the project already holds exactly this text, so a retry of a save that
 *    reached the server (response lost) is answered as a success and writes nothing again.
 *  - STALE: someone else changed the comments after the dealer opened them; never overwritten.
 *  - WRITE: the stored text is still the one the edit started from.
 * Callers that send no `expected` keep the earlier behaviour (always WRITE).
 */
export function decideInstallerCommentsWrite({ current, expected, text } = {}) {
  if (typeof expected !== 'string') return 'WRITE';
  const now = typeof current === 'string' ? current.trim() : '';
  if (now === String(text ?? '').trim()) return 'ALREADY_SAVED';
  return now === expected.trim() ? 'WRITE' : 'STALE';
}

/** The retained correspondence of one project, oldest first, as the project team reads it. */
export async function readCorrespondence(entity, { projectId, accountId } = {}) {
  if (!projectId || !accountId) return [];
  const rows = rowsOf(await entity.filter({ project_id: projectId, account_id: accountId }, { limit: 50 }));
  return rows
    .map((row) => ({
      id: row.id,
      kind: row.kind || CORRESPONDENCE_KIND.INITIAL,
      text: typeof row.text === 'string' ? row.text : '',
      created_date: row.created_date || null,
      created_by_name: row.created_by_name || null,
    }))
    .sort((a, b) => String(a.created_date || '').localeCompare(String(b.created_date || '')));
}
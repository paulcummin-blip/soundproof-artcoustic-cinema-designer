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
 * same project: an existing initial record is kept, so a replayed or retried
 * creation never writes a second copy.
 *
 * @returns {Promise<{saved: boolean, created?: boolean, id?: string, reason?: string}>}
 */
export async function ensureInitialCorrespondence(entity, { projectId, accountId, text, createdByName = null } = {}) {
  const clean = normaliseCorrespondence(text);
  if (!clean) return { saved: true, created: false, reason: 'NONE' };
  if (clean.length > CORRESPONDENCE_LIMIT) return { saved: false, reason: 'LENGTH' };
  if (!projectId || !accountId) return { saved: false, reason: 'SCOPE' };

  const existing = rowsOf(await entity.filter({
    project_id: projectId,
    account_id: accountId,
    kind: CORRESPONDENCE_KIND.INITIAL,
  }, { limit: 1 }));
  if (existing[0]) return { saved: true, created: false, id: existing[0].id };

  const record = await entity.create({
    project_id: projectId,
    account_id: accountId,
    kind: CORRESPONDENCE_KIND.INITIAL,
    text: clean,
    character_count: clean.length,
    created_by_name: createdByName,
  });
  return record?.id ? { saved: true, created: true, id: record.id } : { saved: false, reason: 'WRITE' };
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
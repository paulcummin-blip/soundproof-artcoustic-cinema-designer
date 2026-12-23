import { base44 } from '@/api/base44Client';

const items = result => Array.isArray(result) ? result : result?.items || [];

/**
 * The authorised project catalogue shared by the Project Library and
 * Language & Region.
 *
 * It reads through the Project entity, so the account rule is enforced by the
 * server: a dealer is returned only its own account's projects, and a master
 * administrator is returned every project. Selecting a project here is a
 * browsing action only and never touches the designer's active project.
 */
export async function loadProjectCatalogue({ accountId, admin }) {
  const projects = [];
  const seen = new Set();
  for (let offset = 0; ; offset += 200) {
    const page = items(await (admin
      ? base44.entities.Project.list('-created_date', 200, offset)
      : base44.entities.Project.filter({ account_id: accountId }, '-created_date', 200, offset)));
    const fresh = page.filter(p => !seen.has(p.id));
    projects.push(...fresh);
    fresh.forEach(p => seen.add(p.id));
    if (page.length < 200 || !fresh.length) break;
  }
  return projects.filter(p => p.id && p.account_id && (admin || p.account_id === accountId));
}
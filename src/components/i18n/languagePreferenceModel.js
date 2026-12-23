// ADI-INT-01.2 — the decisions behind the Language & Region interface.
//
// Presentation and selection only. The preference hierarchy itself
// (project → user → account → distributor → en-GB) lives in
// base44/shared/international/policy.js and is never re-implemented here.

export const DOCUMENT_FIELDS = ['technical', 'proposal', 'speaker'];

/**
 * Guards a project's settings against a delayed response. A load is accepted
 * only while it is still the newest request, so a slow response for Project A
 * can never populate the panel showing Project B.
 */
export function createLoadGate() {
  let sequence = 0;
  return {
    begin(projectId) {
      sequence += 1;
      return { sequence, projectId: projectId || null };
    },
    accept(request) {
      return Boolean(request) && request.sequence === sequence;
    },
  };
}

/** Project identity in the selector: name · client · reference. */
export function projectOptionLabel(project, activeProjectId) {
  if (!project) return '';
  return [
    project.name,
    project.client_name,
    project.project_reference,
    project.id === activeProjectId ? 'Open in Designer' : '',
  ].filter(Boolean).join(' · ');
}

/** Searching matches the project name, the client and the reference. */
export function matchesProjectSearch(project, term) {
  const needle = String(term || '').trim().toLowerCase();
  if (!needle) return true;
  return [project?.name, project?.client_name, project?.project_reference]
    .filter(Boolean)
    .some(value => String(value).toLowerCase().includes(needle));
}

/** The primary action names the scope whose settings it saves. */
export function saveLabel(scope, { accountType, title } = {}) {
  if (scope === 'user') return 'Save my defaults';
  if (scope === 'project') return 'Save project settings';
  if (scope === 'account') {
    return accountType === 'distributor' ? 'Save distributor defaults' : 'Save account defaults';
  }
  return 'Save ' + String(title || scope).toLowerCase();
}

/** The confirmation names the project that was updated. */
export function confirmationMessage(scope, projectName) {
  if (scope === 'project') {
    return projectName ? `Language settings saved for ${projectName}.` : 'Language settings saved.';
  }
  return 'Your defaults have been saved.';
}

/** A document language is an explicit project override only when it is set. */
export function isProjectOverride(layer, field) {
  return Boolean(layer && layer[field]);
}
/**
 * proposalRoutes
 * --------------
 * The one place that builds the paths of the Client Proposal workflow. A client
 * proposal belongs to a project, so every path carries the project (and, where it
 * is known, the design version) the designer is already working in.
 *
 * The create flow keeps its original path (/ProposalCentre) so saved links stay
 * valid; it is no longer a destination of its own and is reached only from a
 * project.
 */

export const PROPOSAL_CREATE_PATH = '/ProposalCentre';

/** The project's Proposals tab in its Project Library. */
export function projectProposalsPath(projectId = null) {
  const params = new URLSearchParams({ tab: 'proposals' });
  if (projectId) params.set('projectId', projectId);
  return `/ProjectProposalAssets?${params.toString()}`;
}

/** Create a Client Proposal for a project, carrying the version where one is known. */
export function createProposalPath({ projectId = null, versionId = null, shared = false } = {}) {
  const params = new URLSearchParams({ create: '1' });
  if (projectId) params.set('projectId', projectId);
  if (versionId) params.set('versionId', versionId);
  if (shared) params.set('shared', '1');
  return `${PROPOSAL_CREATE_PATH}?${params.toString()}`;
}

/** Regenerate a saved proposal as a new linked revision, inside its own project. */
export function regenerateProposalPath({ proposalId, projectId = null } = {}) {
  const params = new URLSearchParams({ regenerateFrom: proposalId });
  if (projectId) params.set('projectId', projectId);
  return `${PROPOSAL_CREATE_PATH}?${params.toString()}`;
}
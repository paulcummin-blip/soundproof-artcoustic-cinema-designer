// Only the non-shared wizard calls this. Never accept an account from a URL,
// restored draft or brief. The backend still resolves ownership and enforces RLS.
export function proposalOwnerAccount({ user, master, active, project, projectId, versionIds, versions }) {
  if (!master || user?.role !== 'admin' || !active || active === project?.account_id) return active;
  const owner = project?.account_id;
  if (!owner || !projectId || project.id !== projectId || !versionIds?.length ||
      !versionIds.every(id => id && versions?.some(v =>
        v.id === id && v.project_id === projectId && v.account_id === owner))) {
    throw new Error('The project and selected design accounts could not be verified. Reopen the project and try again.');
  }
  return owner;
}

// The parent owns the image even when an administrator is working for the dealer.
export async function imageOwner(projectId, readProject) {
  if (!projectId) throw new Error('Missing project');
  const parent = await readProject(projectId, { force: true, forceSharedRefresh: true });
  if (parent?.id !== projectId || !parent.account_id) throw new Error('Project owner unavailable');
  return parent.account_id;
}

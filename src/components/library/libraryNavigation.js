export function imageLibraryPath(projectId) {
  return '/ProjectProposalAssets?tab=images&from=documents&projectId=' + encodeURIComponent(projectId);
}

export function libraryReturnPath(projectId, params) {
  if (!projectId) return '/Projects';
  const documents = params.get('from') === 'documents' && params.get('projectId') === String(projectId);
  return '/RoomDesigner?project=' + encodeURIComponent(projectId) + (documents ? '#documents-assets' : '');
}

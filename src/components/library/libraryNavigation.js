export function imageLibraryPath(projectId, versionId) {
  return '/ProjectProposalAssets?tab=images&from=documents&projectId=' + encodeURIComponent(projectId) + (versionId ? '&originVersion=' + encodeURIComponent(versionId) : '');
}

export function libraryReturnPath(projectId, params) {
  if (!projectId) return '/Projects';
  const documents = params.get('from') === 'documents' && params.get('projectId') === String(projectId);
  return '/RoomDesigner?project=' + encodeURIComponent(projectId) + (documents ? '#documents-assets' : '');
}

export function imageDestination(groups, key, versions) {
  if(key==='project') return groups.find(g=>g.key==='project' && g.versionId===null);
  return groups.find(g=>g.key===key && key==='version:'+g.versionId && versions.some(v=>v.id===g.versionId));
}

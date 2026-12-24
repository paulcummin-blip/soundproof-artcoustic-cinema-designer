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

// A missing remembered ID is different from an explicit request or a failed read.
export function libraryEntry(pathname, search, hydration) {
  if (!/^\/ProjectProposalAssets\/?$/i.test(pathname)) return 'normal';
  const params = new URLSearchParams(search);
  const requested = params.get('projectId') || params.get('project') || params.get('id');
  if (requested) return requested === hydration.projectId ? 'normal' : 'switching';
  const missing = hydration.failureType === 'not_found' &&
    ['project_identity', 'readProjectRecord'].includes(hydration.failureOperation);
  if (hydration.status === 'none' ||
      (hydration.status === 'failed' && missing && !hydration.identity)) return 'choose';
  return 'normal';
}

import { base44 } from '@/api/base44Client';
import { readProjectRecord, readProjectVersionRecord } from '@/components/state/projectReadCache';

export async function readSharedIssuedDocuments(projectId, versionId) {
  const response = await base44.functions.invoke('readIssuedProjectDocuments', {
    project_id: projectId, version_id: versionId,
  });
  if (!Array.isArray(response?.data?.items)) throw new Error('Issued documents could not be verified.');
  return response.data;
}

export async function readSharedDocumentDesign(projectId, versionId) {
  const project = await readProjectRecord(projectId);
  const version = await readProjectVersionRecord(versionId);
  if (project?.id !== projectId || version?.id !== versionId || version.project_id !== projectId) {
    throw new Error('The selected shared design could not be verified.');
  }
  return { project, version };
}

import { readIssuedFile } from './issuedDocumentActions.js';
import { base44 } from '@/api/base44Client';
import { invokePilotRequest } from '@/components/state/pilotRequestCoordination';
import { readProjectRecord, readProjectVersionRecord } from '@/components/state/projectReadCache';

export async function readSharedIssuedDocuments(projectId, versionId) {
  const response = await readIssuedFile({
    project_id: projectId, version_id: versionId,
  });
  if (!Array.isArray(response?.data?.items)) throw new Error('Issued documents could not be verified.');
  return { ...response.data, items: response.data.items.map(record => ({ ...record, sharedLibraryRecord: true })) };
}

// Version discovery and report snapshots use the existing project-level grant.
export async function readSharedLibrary(projectId) {
  const response = await invokePilotRequest(base44, { action: 'read_project_report', project_id: projectId, library: true });
  const data = response?.data;
  if (data?.project_id !== projectId || !Array.isArray(data.versions) || !Array.isArray(data.items)) {
    throw new Error('The shared Project Library could not be verified.');
  }
  const exportPage = [];
  for (const version of data.versions) {
    // The document reader enforces the controlled-save boundary on the project and version.
    if (!data.controlled_save || !version.controlled_save) continue;
    const documents = await readSharedIssuedDocuments(projectId, version.id);
    exportPage.push(...documents.items);
  }
  return { versionPage: data.versions, snapshotPage: data.items, exportPage };
}

export async function readSharedDocumentDesign(projectId, versionId) {
  const project = await readProjectRecord(projectId);
  const version = await readProjectVersionRecord(versionId);
  if (project?.id !== projectId || version?.id !== versionId || version.project_id !== projectId) {
    throw new Error('The selected shared design could not be verified.');
  }
  return { project, version };
}
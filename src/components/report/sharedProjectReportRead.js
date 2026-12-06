import { base44 } from '@/api/base44Client';
import { invokePilotRequest } from '@/components/state/pilotRequestCoordination';

export async function readSharedProjectReportRows(projectId, versionId) {
  const response = await invokePilotRequest(base44, {
    action: 'read_project_report',
    project_id: projectId,
    version_id: versionId,
  });
  if (!Array.isArray(response?.data?.items)) throw new Error('Shared report snapshots could not be verified.');
  return response.data.items;
}

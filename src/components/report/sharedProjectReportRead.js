import { fetchDurablePublication } from '@/components/engineering/versionedEngineeringAuthority';
import { loadReportSnapshot } from './reportSnapshotStore';
import { base44 } from '@/api/base44Client';
import { invokePilotRequest } from '@/components/state/pilotRequestCoordination';

import { getEngineeringReadScope } from '@/components/state/sharedProjectStore';
import { getEditingControlState } from '@/components/state/editingControlStore';
import { subscribeReportSourceStored } from '@/components/proposal/sourceAuthority/reportSourceSignal';

// A report and its saved-fingerprint reader mount together. Share only the
// outstanding lookup for the same authority. Never keep the result.
const pendingRows = new Map();
export function readSharedProjectReportRows(projectId, versionId) {
  const scope = () => {
    const state = getEditingControlState();
    return JSON.stringify([projectId, versionId, getEngineeringReadScope(projectId),
      state.projectId, state.session, state.fence, state.status]);
  };
  const key = scope();
  if (pendingRows.has(key)) return pendingRows.get(key);
  const discard = () => { if (pendingRows.get(key) === pending) pendingRows.delete(key); };
  const off = subscribeReportSourceStored(event => {
    if (event?.projectId === projectId && (!event.versionId || event.versionId === versionId)) discard();
  });
  const pending = requestReportRows(projectId, versionId, () => key === scope()).then(rows => {
    if (key !== scope() || pendingRows.get(key) !== pending) throw new Error('The report source changed.');
    return rows;
  }).finally(() => { off(); discard(); });
  pendingRows.set(key, pending);
  return pending;
}
async function requestReportRows(projectId, versionId, isCurrent) {
  const response = await invokePilotRequest(base44, {
    action: 'read_project_report',
    project_id: projectId,
    version_id: versionId,
  }, {isCurrent});
  if (!Array.isArray(response?.data?.items)) throw new Error('Shared report snapshots could not be verified.');
  return response.data.items;
}

export async function readSharedProjectReport(projectId, versionId) {
  const durable = await fetchDurablePublication(projectId, versionId);
  return loadReportSnapshot({
    projectId, versionId, reportType: 'project', readRows: readSharedProjectReportRows,
    currentFingerprint: durable?.version?.published_fingerprint || durable?.publication?.engineering_fingerprint || null,
  });
}

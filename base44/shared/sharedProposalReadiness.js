import { parseEditingFlag } from './sharedEngineeringPublication.js';
import { documentError } from './controlledDocumentWrite.js';

const rows = page => Array.isArray(page) ? page : page?.items;

// One authorised version. Recheck the grant after both lists are materialised.
// No signed URLs, notes, grant fields or other versions travel with the result.
export async function sharedReadiness(scope, recheck, enabled) {
  const { project, version, entities, shared } = scope;
  if (!scope.viaShared || !parseEditingFlag(enabled) || shared?.pair?.editable !== true ||
      project.controlled_save !== true || version.controlled_save !== true ||
      !project.account_id || project.account_id !== version.account_id ||
      version.project_id !== project.id || !shared.grant?.active) throw documentError(403,'Editing access is required.');
  const key = { project_id:project.id, version_id:version.id, account_id:project.account_id };
  const snapshots = rows(await entities.ReportSnapshot.filter({ ...key, report_type:'project' }, {sort:'-generated_at',limit:50}));
  const items = rows(await entities.ProjectAssetExport.filter({ ...key, document_type:'speaker_design' }, {sort:'-exported_at',limit:200}));
  const pinned = row => Object.keys(key).every(k=>row?.[k]===key[k]);
  if (!Array.isArray(snapshots) || !Array.isArray(items) ||
      !snapshots.every(r=>pinned(r) && r.report_type==='project') ||
      !items.every(r=>pinned(r) && r.document_type==='speaker_design')) throw documentError(503,'Document check unavailable.');
  const fresh = await recheck();
  if (!fresh.viaShared || !fresh.shared?.grant?.active || fresh.shared.pair?.editable!==true ||
      fresh.shared.grant.id !== shared.grant.id || fresh.shared.grant.generation !== shared.grant.generation ||
      fresh.project.id !== project.id || fresh.project.account_id !== project.account_id ||
      fresh.project.updated_date !== project.updated_date || fresh.version.id !== version.id ||
      fresh.version.updated_date !== version.updated_date ||
      fresh.version.published_fingerprint !== version.published_fingerprint) throw documentError(409,'The design or access changed. Reopen the project.');
  const {id,active_version_id,room_height,room_width,room_length} = project;
  const {version_number,version_name,updated_date,published_fingerprint,design_state} = version;
  return { project:{id,active_version_id,room_height,room_width,room_length},
    version:{id:version.id,project_id:id,version_number,version_name,updated_date,published_fingerprint,design_state},
    snapshots,items };
}

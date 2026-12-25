import {digest} from '../proposalApproval/documentDecision.js';
import {restoredSampleDates} from './restoredSampleDates.js';

// Only reconstruct historical inputs to verification of the source. The
// editor, new approvals and exports always use the current assets unchanged.
export async function sourcePhotoHistory(entities, source, photos, approvedAt, dates = restoredSampleDates) {
  if (!entities.Project?.get || !photos.some(row=>row.is_sample === true)) return null;
  const recovered = await Promise.all(photos.map(async row=>{
    if (row.is_sample !== true) return row;
    const date = dates[await digest(row)];
    if (!date || !(Date.parse(date+'Z') <= Date.parse(approvedAt) &&
        Date.parse(approvedAt) < Date.parse(row.updated_date+'Z'))) return row;
    return {...row,updated_date:date};
  }));
  if (!recovered.some((row,i)=>row!==photos[i])) return null;
  const project = await entities.Project.get(source.project_id);
  if (project?.is_sample!==true || project.id!==source.project_id || project.account_id!==source.account_id) return null;
  return recovered;
}

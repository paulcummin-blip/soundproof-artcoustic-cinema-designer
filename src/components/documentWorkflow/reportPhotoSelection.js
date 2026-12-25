import { privatePhoto } from '../library/gallery/privateImage.js';

export function eligiblePhotos(rows, projectId, versionId) {
  if (!projectId || !versionId) return [];
  return rows.filter(row => row?.id && row.project_id === projectId && privatePhoto(row.file_url)
    && !row.archived && row.usage !== 'do_not_use' && row.proposal_importance !== 'Do Not Use'
    && !row.comparison_enabled && !row.seating_style && row.image_purpose !== 'seating_option'
    && (row.scope === 'version' ? row.version_id === versionId
      : (!row.scope || row.scope === 'project') && !row.version_id));
}

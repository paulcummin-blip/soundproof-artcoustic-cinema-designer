import { privatePhoto } from '@/components/library/gallery/privateImage.js';

export function eligiblePhotos(rows, projectId, versionId) {
  if (!projectId || !versionId) return [];
  return rows.filter(row => row?.id && row.project_id === projectId && privatePhoto(row.file_url)
    && row.usage !== 'do_not_use' && !row.comparison_enabled
    && (row.scope === 'version' ? row.version_id === versionId
      : (!row.scope || row.scope === 'project') && !row.version_id));
}

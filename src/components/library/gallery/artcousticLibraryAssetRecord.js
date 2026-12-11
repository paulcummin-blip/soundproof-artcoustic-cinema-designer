/**
 * artcousticLibraryAssetRecord.js
 * -------------------------------
 * The project image a designer creates by choosing an Artcoustic Image Library
 * image. It is an ordinary project image — same slot ordering, usage, scope and
 * proposal controls as an upload — that reuses the library's stored file (no
 * second copy) and records where it came from. Because the project keeps its
 * own record, editing, archiving or removing the library image never changes it.
 */

import { slotAssetType, slotNumber } from '@/components/proposal/assetSlotAuthority';
import { IMAGE_PRESENTATION, IMAGE_PURPOSE } from '@/components/proposal/images/proposalImagePlacementAuthority';
import { artcousticImageLabel } from '@/components/proposal/images/artcousticFallbackAuthority';

export function buildLibraryAssetRecord({ image, slot, projectId, accountId, scope, versionId }) {
  return {
    project_id: projectId,
    account_id: accountId,
    slot,
    asset_type: slotAssetType(slot),
    file_url: image.file_url,
    caption: '',
    order_index: slotNumber(slot) ?? 0,
    category: 'Other',
    proposal_importance: 'Preferred',
    scope,
    version_id: versionId,
    image_purpose: IMAGE_PURPOSE.WHOLE_ROOM,
    image_presentation: IMAGE_PRESENTATION.FULL_WIDTH,
    artcoustic_library_id: image.id,
    artcoustic_label: artcousticImageLabel(image),
  };
}
/**
 * readProjectImagery
 * ------------------
 * Whether the project's Library holds at least one image the proposal can use,
 * read fresh at the moment the designer asks to create the proposal — so an
 * image added in the Library a moment ago is never missed.
 *
 * It reads exactly the images the proposal itself composes with
 * (resolvePackImages: the selected versions' own images, then the project-wide
 * ones), and applies the same usability rule (a hidden "Do not use" image does
 * not count).
 *
 * The result is 'has', 'none', or 'unknown'. Unknown — a shared project whose
 * Library this login cannot read, or a read that failed — never blocks and never
 * prompts: the proposal is created as it always was.
 */

import { base44 } from '@/api/base44Client';
import { isSharedProject } from '@/components/state/sharedProjectStore';
import { resolvePackImages } from '@/components/library/imageScopeAuthority';
import { hasProjectSpecificImagery } from '@/components/proposal/images/artcousticFallbackAuthority';

export const PROJECT_IMAGERY = Object.freeze({ HAS: 'has', NONE: 'none', UNKNOWN: 'unknown' });

export async function readProjectImagery({ projectId, versionIds = [] }) {
  if (!projectId || isSharedProject(projectId)) return PROJECT_IMAGERY.UNKNOWN;
  try {
    const result = await base44.entities.ProposalAsset.filter({ project_id: projectId });
    const assets = Array.isArray(result) ? result : (result?.items || []);
    const images = resolvePackImages({ assets, versionIds });
    return hasProjectSpecificImagery(images) ? PROJECT_IMAGERY.HAS : PROJECT_IMAGERY.NONE;
  } catch {
    return PROJECT_IMAGERY.UNKNOWN;
  }
}

export default readProjectImagery;
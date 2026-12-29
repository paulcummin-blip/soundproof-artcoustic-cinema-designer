/** Thin re-export (repo-root `shared/`): the one implementation lives in base44/shared/bassPlacement. */
export * from "../../../base44/shared/bassPlacement/stage1/stage1FamilyRegistry.js";

// Public product definitions for both the placement engine and the designer.
export { SUBWOOFER_BASS_CAPABILITIES } from '../../../base44/shared/subwooferBassCapabilities.js';
export { normaliseModelKey, canonicalProductId, hasLegacySurroundSuffix, canonicaliseRoleModelMap } from '../../../base44/shared/modelKeyNormaliser.js';

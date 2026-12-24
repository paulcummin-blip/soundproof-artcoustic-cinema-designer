/**
 * reportVisualContext.js (repo-root `shared/` — thin re-export)
 * -------------------------------------------------------------
 * The Project Library visual context lives in
 * base44/shared/reportDesignIntent/reportVisualContext.js and is the ONLY
 * implementation. This file exists only so a root `shared/` import path resolves
 * to it.
 */

export * from '../../base44/shared/reportDesignIntent/reportVisualContext.js';
export { default } from '../../base44/shared/reportDesignIntent/reportVisualContext.js';
// The Project Library photograph rule, served through this already bundled entry.
export { projectPhoto } from '../../base44/shared/proposalApproval/projectPhoto.js';
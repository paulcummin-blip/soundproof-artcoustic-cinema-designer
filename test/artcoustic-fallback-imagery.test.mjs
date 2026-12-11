/**
 * artcoustic-fallback-imagery.test.mjs
 * ------------------------------------
 * Approved Artcoustic imagery as the fallback for Client Proposal image
 * placements, composed by the existing planner.
 *
 * Checks, and nothing else:
 *   - the automatic fallback is offered only when the project has no usable image,
 *     and images the designer chose from the library count as project images;
 *   - Artcoustic imagery never becomes the cover, joins the narrative flow, the
 *     gallery, the seating page or a comparison page;
 *   - it fills landscape feature placements only, each image at most once, and
 *     varies across categories before any repeats;
 *   - every Artcoustic image carries the "illustrative" caption;
 *   - the same proposal always reads the same images; two proposals may differ;
 *   - with no approved image uploaded, the plan is exactly what it was before;
 *   - the project-imagery check ignores Artcoustic images and hidden images.
 *
 * Pure functions only: nothing is fetched, written or rendered.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { EDITORIAL_ROLE } from '../src/components/proposal/images/proposalImagePlacementAuthority.js';
import {
  composeSectionSlots,
  planProposalImages,
  resolveCoverAssetId,
} from '../src/components/proposal/images/proposalImagePlanner.js';
import {
  ARTCOUSTIC_FALLBACK_LIMIT,
  ARTCOUSTIC_IMAGE_CAPTION,
  ARTCOUSTIC_INSTALLATION_LABEL,
  artcousticImageLabel,
  hasProjectSpecificImagery,
  isArtcousticFallback,
  selectArtcousticFallbackImages,
  withArtcousticFallback,
} from '../src/components/proposal/images/artcousticFallbackAuthority.js';
import { SYSTEM_SUMMARY_SECTIONS } from '../src/components/proposal/proposalSections.js';

const record = (id, category, n = 0) => ({
  id,
  category,
  file_url: `https://files.example/artcoustic-${id}.jpg`,
  created_date: `2026-01-0${1 + n}T10:00:00Z`,
});

const LIBRARY = [
  record('c1', 'cinema', 0), record('c2', 'cinema', 1),
  record('m1', 'media_room', 2), record('l1', 'lifestyle', 3),
  record('p1', 'product', 4), record('d1', 'detail', 5),
  record('c3', 'cinema', 6),
];

const projectImage = (id, patch = {}) => ({
  id,
  scope: 'project',
  version_id: null,
  asset_type: 'gallery',
  file_url: `https://files.example/project-${id}.jpg`,
  caption: '',
  usage: 'gallery',
  ...patch,
});

const SECTIONS = SYSTEM_SUMMARY_SECTIONS
  .filter((def) => def.type !== 'cover')
  .map((def, index) => ({ id: `sec-${def.type}`, section_type: def.type, is_enabled: true, order_index: index + 1 }));
const SLOTS = composeSectionSlots({ sections: SECTIONS, sectionTypes: SYSTEM_SUMMARY_SECTIONS.map((d) => d.type) });

const planFor = (assets) => planProposalImages({
  assets,
  sectionSlots: SLOTS,
  coverAssetId: resolveCoverAssetId({ assets, coverImageUrl: null }),
});

test('selection draws one image per category before any category repeats, and never lists an image twice', () => {
  const picked = selectArtcousticFallbackImages({ records: LIBRARY, seed: 'proposal-1' });
  assert.equal(picked.length, ARTCOUSTIC_FALLBACK_LIMIT);
  assert.equal(new Set(picked.map((p) => p.file_url)).size, picked.length);
  assert.equal(new Set(picked.map((p) => p.artcoustic_category)).size, 5, 'five images, five categories');
  picked.forEach((p) => {
    assert.equal(p.caption, ARTCOUSTIC_IMAGE_CAPTION);
    assert.equal(isArtcousticFallback(p), true);
  });
});

test('a proposal always reads the same images; the seed only rotates where a category starts', () => {
  const a = selectArtcousticFallbackImages({ records: LIBRARY, seed: 'proposal-1' }).map((p) => p.id);
  const again = selectArtcousticFallbackImages({ records: [...LIBRARY].reverse(), seed: 'proposal-1' }).map((p) => p.id);
  assert.deepEqual(a, again);
  const rotations = new Set(
    ['a', 'b', 'c', 'd', 'e', 'f'].map((seed) => selectArtcousticFallbackImages({ records: LIBRARY, seed })[0].id),
  );
  assert.ok(rotations.size > 1, 'different proposals do not all open on the same photograph');
});

test('too few approved images: nothing repeats and nothing is invented', () => {
  const picked = selectArtcousticFallbackImages({ records: [record('only', 'cinema')], seed: 's' });
  assert.equal(picked.length, 1);
  assert.deepEqual(selectArtcousticFallbackImages({ records: [], seed: 's' }), []);
  assert.deepEqual(selectArtcousticFallbackImages({ records: [{ id: 'x', category: 'cinema' }], seed: 's' }), [], 'no file, no image');
  assert.deepEqual(selectArtcousticFallbackImages({ records: [record('y', 'unknown')], seed: 's' }), [], 'unknown category ignored');
});

test('automatic fallback is offered ONLY when the project has no usable image', () => {
  const project = [projectImage('a'), projectImage('b')];
  // Any usable project image: nothing is added automatically.
  assert.equal(withArtcousticFallback({ projectImages: project, fallbackRecords: LIBRARY, seed: 's' }), project);
  assert.equal(withArtcousticFallback({ projectImages: [projectImage('a')], fallbackRecords: LIBRARY, seed: 's' }).length, 1);
  // Only hidden images: none is usable, so the fallback is offered.
  const hidden = [{ ...projectImage('h'), usage: 'do_not_use' }];
  assert.ok(withArtcousticFallback({ projectImages: hidden, fallbackRecords: LIBRARY, seed: 's' }).some(isArtcousticFallback));
  // Nothing in the library: unchanged.
  assert.equal(withArtcousticFallback({ projectImages: [], fallbackRecords: [], seed: 's' }).length, 0);
});

test('an image the designer chose from the library is a project image that suppresses the fallback', () => {
  const chosen = { ...projectImage('lib'), artcoustic_library_id: 'x', artcoustic_label: 'Illustrative installation image, not this client\u2019s room' };
  assert.equal(hasProjectSpecificImagery([chosen]), true);
  assert.equal(withArtcousticFallback({ projectImages: [chosen], fallbackRecords: LIBRARY, seed: 's' }).length, 1);
});

test('archived library images are never offered, and every chosen image states what it is', () => {
  const archived = LIBRARY.map((record) => ({ ...record, archived: true }));
  assert.equal(selectArtcousticFallbackImages({ records: archived, seed: 's' }).length, 0);
  assert.equal(artcousticImageLabel({ category: 'cinema' }), ARTCOUSTIC_INSTALLATION_LABEL);
  assert.equal(artcousticImageLabel({ category: 'product', product_model: 'Q6-3' }), 'Artcoustic Q6-3');
});

test('with no project image the plan fills landscape placements from Artcoustic imagery, never the cover', () => {
  const assets = withArtcousticFallback({ projectImages: [], fallbackRecords: LIBRARY, seed: 's' });
  assert.equal(resolveCoverAssetId({ assets, coverImageUrl: null }), null, 'Artcoustic imagery is never chosen as the cover');
  const plan = planFor(assets);
  assert.equal(plan.coverPlacement, null);
  assert.equal(plan.seatingPlacements.length, 0);
  assert.equal(plan.comparisonPlacements.length, 0);
  assert.equal(plan.flowImages.length, 0, 'never joins the narrative flow');
  assert.equal(plan.galleryImages.length, 0, 'never joins the gallery');
  assert.deepEqual(
    plan.placements.map((p) => p.editorial_role),
    ['landscape_feature', 'landscape_feature', 'landscape_feature', 'landscape_feature', 'closing_feature'],
    'overview, the three structures and the closing page',
  );
  assert.ok(plan.placements.length <= ARTCOUSTIC_FALLBACK_LIMIT);
  const urls = plan.placements.map((p) => p.source_asset_id);
  assert.equal(new Set(urls).size, urls.length, 'each image is used once');
});

test('project images keep every early placement and the cover when Artcoustic imagery is added', () => {
  const project = [projectImage('a', { asset_type: 'cover_image' }), projectImage('b'), projectImage('c')];
  const before = planFor(project);
  const after = planFor(withArtcousticFallback({ projectImages: project, fallbackRecords: LIBRARY, seed: 's' }));
  assert.equal(after.coverPlacement?.source_asset_id, before.coverPlacement?.source_asset_id);
  const projectIds = new Set(project.map((p) => p.id));
  const projectPlacements = (plan, role) => plan.placements
    .filter((p) => projectIds.has(p.source_asset_id) && p.editorial_role === role)
    .map((p) => `${p.editorial_role}:${p.section_id}:${p.source_asset_id}`);
  // The project's own cover and landscape placements are exactly as before. A
  // narrative flow image may settle on a different page, because the added
  // landscape pages now occupy their own sections; it is still placed.
  for (const role of [EDITORIAL_ROLE.COVER, EDITORIAL_ROLE.LANDSCAPE_FEATURE]) {
    assert.deepEqual(projectPlacements(after, role), projectPlacements(before, role), `project ${role} placements are unchanged`);
  }
  const placedSources = (plan) => new Set(plan.placements.filter((p) => projectIds.has(p.source_asset_id)).map((p) => p.source_asset_id));
  assert.deepEqual([...placedSources(after)].sort(), [...placedSources(before)].sort(), 'every project image is still placed');
  after.placements
    .filter((p) => !projectIds.has(p.source_asset_id))
    .forEach((p) => {
      assert.ok(
        [EDITORIAL_ROLE.LANDSCAPE_FEATURE, EDITORIAL_ROLE.CLOSING_FEATURE].includes(p.editorial_role),
        `Artcoustic imagery filled a ${p.editorial_role} placement`,
      );
    });
  assert.equal(after.usableCount, before.usableCount, 'the project image count is not inflated');
});

test('the imagery check counts only usable project images', () => {
  assert.equal(hasProjectSpecificImagery([]), false);
  assert.equal(hasProjectSpecificImagery(selectArtcousticFallbackImages({ records: LIBRARY, seed: 's' })), false);
  assert.equal(hasProjectSpecificImagery([projectImage('a')]), true);
  assert.equal(hasProjectSpecificImagery([projectImage('a', { usage: 'do_not_use' })]), false);
});
/**
 * galleryOrder.js
 * ---------------
 * The Library gallery's ordering rules over the existing image slots. An image's
 * position IS its slot (Image 1 to Image 10), which is what the proposal and
 * reports already read, so ordering, uploading and moving between scopes only
 * ever write the existing `slot` and `order_index` fields. Nothing new is stored.
 *
 * Pure functions: no fetching, no writing, no side effects.
 */

import {
  IMAGE_SLOT_KEYS,
  isCoverAsset,
  slotNumber,
} from '@/components/proposal/assetSlotAuthority';
import { resolveScopedSlotAssignments } from '@/components/library/imageScopeAuthority';

/** The most images one gallery holds: the ten image slots. */
export const MAX_GALLERY_IMAGES = IMAGE_SLOT_KEYS.length;

/** A gallery's images in slot order: [{ asset, slot }]. */
export function galleryItems(assignments) {
  const bySlot = assignments?.bySlot || {};
  return IMAGE_SLOT_KEYS.filter((slot) => bySlot[slot]).map((slot) => ({ asset: bySlot[slot], slot }));
}

/** The slots a gallery has free, in order. */
export function freeSlots(assignments) {
  const bySlot = assignments?.bySlot || {};
  return IMAGE_SLOT_KEYS.filter((slot) => !bySlot[slot]);
}

/** The record fields that put one image in a slot. */
export function slotPatch(asset, slot) {
  const patch = { slot, order_index: slotNumber(slot) };
  // A cover that was marked only by its old slot or type keeps being the cover
  // once it holds a numbered slot.
  if (isCoverAsset(asset) && asset.usage !== 'cover') patch.usage = 'cover';
  return patch;
}

/**
 * Move the image at `fromIndex` to `toIndex`. The gallery is closed up in its new
 * order, one slot per position, and only the images whose stored slot or order
 * actually changes are returned: [{ id, patch }].
 */
export function planReorder(items, fromIndex, toIndex) {
  const list = Array.isArray(items) ? items : [];
  if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0
    || fromIndex >= list.length || toIndex >= list.length) return [];

  const next = list.slice();
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);

  const changes = [];
  next.forEach(({ asset }, index) => {
    const slot = IMAGE_SLOT_KEYS[index];
    const patch = slotPatch(asset, slot);
    const unchanged = asset.slot === slot
      && Number(asset.order_index) === patch.order_index
      && !('usage' in patch);
    if (!unchanged) changes.push({ id: asset.id, patch });
  });
  return changes;
}

/**
 * The slots new uploads take in a gallery: its free slots, in order, for as many
 * files as there is room for. `accepted` is how many can be added.
 */
export function planUploads(assignments, fileCount) {
  const slots = freeSlots(assignments).slice(0, Math.max(0, fileCount));
  return { slots, accepted: slots.length, skipped: Math.max(0, fileCount - slots.length) };
}

/**
 * The slot fields for an image moving to another scope's gallery. It keeps its
 * own slot when that is free there, otherwise it takes the first free slot. With
 * no free slot the record is left as it is, exactly as before.
 */
export function planScopeMove(assets, asset, targetScopeKey, currentScopeKey) {
  const current = resolveScopedSlotAssignments(assets, currentScopeKey).byId[asset.id] || null;
  const target = resolveScopedSlotAssignments(assets, targetScopeKey);
  const taken = (slot) => Boolean(target.bySlot[slot]) && target.bySlot[slot].id !== asset.id;
  const slot = current && IMAGE_SLOT_KEYS.includes(current) && !taken(current)
    ? current
    : IMAGE_SLOT_KEYS.find((candidate) => !taken(candidate));
  return slot ? slotPatch(asset, slot) : {};
}
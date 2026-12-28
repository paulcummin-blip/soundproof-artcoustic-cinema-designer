// subwooferDrawingAuthority.js
// ---------------------------------------------------------------------------
// A subwoofer cabinet may only be DRAWN once its actual product model is known
// and the product registry supplies its physical dimensions.
//
// A Stage 1 arrangement is product-independent: it establishes the intended
// quantity and recommended positions only. Those instances stay in the design
// (quantity, positions, product-independent acoustic placement evidence) but
// have no cabinet until a model is selected, so nothing is drawn with an
// assumed or invented size.
//
// Pure. Reads the registry; changes no instance, position or calculation.
// ---------------------------------------------------------------------------

import { getSpeakerModelMeta } from "@/components/models/speakers/registry";
import { subwooferModelKey } from "@/components/utils/subwooferDisplayLabel";

/** True when the model names a real product with registry dimensions. */
export function hasDrawableSubwooferModel(model, orientation) {
  const value = String(model ?? "").trim();
  if (!value) return false;
  const meta = getSpeakerModelMeta(value, orientation) || {};
  return !meta.notFound
    && meta.category === "SUBWOOFERS"
    && Number(meta.widthM) > 0
    && Number(meta.heightM) > 0
    && Number(meta.depthM) > 0;
}

/** A specified active design is only calculable with known physical cabinets. */
export function hasUnknownInstalledSubwoofer(instances) {
  return (Array.isArray(instances) ? instances : []).some(sub =>
    sub?.enabled !== false && !hasDrawableSubwooferModel(sub?.modelKey ?? sub?.model, sub?.orientation));
}

/** Keep only the subwoofers whose cabinet can truthfully be drawn. */
export function drawableSubwoofers(subwoofers) {
  return (Array.isArray(subwoofers) ? subwoofers : [])
    .filter((sub) => hasDrawableSubwooferModel(sub?.modelKey ?? sub?.model, sub?.orientation));
}

/**
 * The Front/Rear model selector value for a group's ENABLED instances.
 *   null        → no product selected (or the group is only partly specified):
 *                 the selector asks the designer to select a model.
 *   "<key>"     → every instance shares one identified product.
 *   "__mixed__" → the group genuinely holds more than one identified product.
 * An instance without a model is unspecified, never a second product, so an
 * arrangement applied before any model was chosen is never reported as Mixed.
 */
export function resolveGroupModelDisplay(enabledInstances) {
  const enabled = Array.isArray(enabledInstances) ? enabledInstances : [];
  const keys = enabled.map((item) => subwooferModelKey(item?.model));
  const identified = new Set(keys.filter(Boolean));
  if (identified.size > 1) return "__mixed__";
  if (identified.size === 1 && keys.every(Boolean)) return [...identified][0];
  return null;
}

/**
 * Every enabled subwoofer has a selected product. A layout without products is
 * a valid, incomplete design: the bass design is complete only when this holds.
 */
export function allEnabledSubwoofersHaveModels(instancesOrSubs) {
  const enabled = (Array.isArray(instancesOrSubs) ? instancesOrSubs : [])
    .filter((item) => item && item.enabled !== false);
  return enabled.length > 0
    && enabled.every((item) => String(item?.model ?? item?.modelKey ?? "").trim().length > 0);
}
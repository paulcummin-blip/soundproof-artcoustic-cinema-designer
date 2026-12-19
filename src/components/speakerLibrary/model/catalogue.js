// LIBRARY-02 — product catalogue. Consolidates selector variants of one physical
// loudspeaker (for example "evolve-2-1" and "evolve-2-1_s") into one product while
// keeping every variant's own entry, so role-specific differences stay visible.

import { canonicalProductId, normaliseModelKey } from "@/components/utils/modelKeyNormaliser";
import { getModelDisplayOrder } from "@/components/models/speakers/registry";

const CATEGORY_LABELS = {
  LCR: "Front stage (LCR)",
  SURROUNDS: "Surround",
  ARCHITECT: "Architect",
  SUBWOOFERS: "Subwoofer",
};

export const categoryLabel = (category) => CATEGORY_LABELS[category] || category || "Other";

const speakerProductKey = (record) => canonicalProductId(record.canonicalProductId || record.model || record.id);

export function buildCatalogue(sources) {
  const groups = new Map();

  for (const entry of sources.registryModels) {
    const key = canonicalProductId(entry.key);
    if (!groups.has(key)) groups.set(key, { key, variants: [] });
    groups.get(key).variants.push({ key: entry.key, entry });
  }

  // Products held only in the speaker data table are still catalogue products.
  for (const record of sources.speakerRecords) {
    const key = speakerProductKey(record);
    if (!groups.has(key)) groups.set(key, { key, variants: [], staticOnly: true, fallbackName: record.model });
  }

  const products = [...groups.values()].map((group) => {
    const base = group.variants.find((v) => v.key === group.key) || group.variants[0] || null;
    const roles = [...new Set(group.variants.map((v) => v.entry.category))];
    const speakerType = sources.speakerRecords.find((r) => speakerProductKey(r) === group.key)?.type;
    const isSubwoofer = roles.includes("SUBWOOFERS") || speakerType === "subwoofer";
    return {
      key: group.key,
      name: base?.entry.label || group.fallbackName || group.key,
      category: isSubwoofer ? "SUBWOOFERS" : (base?.entry.category || "OTHER"),
      roles,
      variants: group.variants,
      isSubwoofer,
      hidden: group.variants.length > 0 && group.variants.every((v) => v.entry.hiddenFromSelector),
      staticOnly: Boolean(group.staticOnly),
    };
  });

  products.sort((a, b) => {
    const order = getModelDisplayOrder(a.key) - getModelDisplayOrder(b.key);
    return order !== 0 ? order : a.name.localeCompare(b.name);
  });
  return products;
}

/** All sources' records for one product, gathered without altering any of them. */
export function gatherProductSources(product, sources) {
  const speaker = sources.speakerRecords.filter((r) => speakerProductKey(r) === product.key);
  const dims = Object.values(sources.dimensionCatalogue || {})
    .find((d) => canonicalProductId(d.model) === product.key) || null;
  const subKey = Object.keys(sources.subPerformance).find((k) => normaliseModelKey(k) === product.key);
  const overrideKey = Object.keys(sources.overrides || {}).find((k) => normaliseModelKey(k) === product.key);
  return {
    speaker,
    dims,
    subPerf: subKey ? sources.subPerformance[subKey] : null,
    subDims: subKey ? sources.subDimsMM[subKey] : null,
    override: overrideKey ? sources.overrides[overrideKey] : null,
  };
}

/** Matches Speaker Database records (already restricted to Artcoustic by the backend). */
export function matchDatabase(product, dbData) {
  if (!dbData?.products) return { product: null, spec: null, allSpecs: [], documents: [] };
  const strip = (name) => String(name || "").replace(/^artcoustic[\s-]*/i, "");
  // LIBRARY-03A: a record the library created is found by its own key first.
  const match = dbData.products.find((p) => p.library_product_key === product.key)
    || dbData.products.find((p) =>
      [p.model, strip(p.full_product_name)].some((n) => n && canonicalProductId(n) === product.key));
  if (!match) return { product: null, spec: null, allSpecs: [], documents: [] };
  const allSpecs = (dbData.specifications || []).filter((s) => s.product_id === match.id);
  const spec = allSpecs.find((s) => s.id === match.current_specification_id)
    || allSpecs.find((s) => s.is_current && s.library?.publication_state !== "draft") || null;
  const documents = (dbData.documents || []).filter((d) => d.product_id === match.id);
  return { product: match, spec, allSpecs, documents };
}
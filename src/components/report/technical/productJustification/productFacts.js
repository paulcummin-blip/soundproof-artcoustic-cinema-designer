/**
 * productFacts.js
 * ---------------
 * REPORT-04. The selected products of ONE design version as structured facts,
 * read from the very strings the Technical Report's "Products Selected" block
 * prints ("Q8-5 × 3", "SUB4-12 × 2 (front)", "C4-1 × 2 centre cabinets").
 *
 * Reading the printed schedule, rather than deriving products a second time,
 * means a justification can never name a product, a quantity or a side the
 * report's own product schedule does not state. Pure; nothing is recalculated.
 */

const COUNT_WORDS = ['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

/** A quantity as a word up to twelve, otherwise as digits. */
export const countWord = (n) => (Number.isInteger(n) && n >= 0 && n < COUNT_WORDS.length ? COUNT_WORDS[n] : String(n));

/** Capitalised quantity word, for the start of a sentence. */
export const capitalCountWord = (n) => {
  const word = countWord(n);
  return word.charAt(0).toUpperCase() + word.slice(1);
};

/** "A", "A and B", "A, B and C". */
export const joinList = (items) => {
  const list = items.filter(Boolean);
  if (list.length <= 1) return list[0] || '';
  return `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
};

/** One schedule entry such as "Q8-5 × 3" → { name, count, centreCabinets }. */
export function parseProductEntry(text) {
  let rest = String(text ?? '').trim();
  if (!rest) return null;
  const centreCabinets = /\bcentre cabinets\b/i.test(rest);
  rest = rest.replace(/\s*centre cabinets(\s*\(vertical\))?/i, '').trim();
  const match = rest.match(/^(.*?)(?:\s*×\s*(\d+))?$/);
  const name = String(match?.[1] ?? rest).trim();
  if (!name) return null;
  const count = match?.[2] ? Number(match[2]) : 1;
  return { name, count, centreCabinets };
}

const parseLayer = (list) => {
  const entries = (Array.isArray(list) ? list : [])
    .flatMap((value) => String(value ?? '').split(/,\s*/))
    .map(parseProductEntry)
    .filter(Boolean);
  const merged = new Map();
  entries.forEach((entry) => {
    const previous = merged.get(entry.name) || { name: entry.name, count: 0, centreCabinets: false };
    previous.count += entry.count;
    previous.centreCabinets = previous.centreCabinets || entry.centreCabinets;
    merged.set(entry.name, previous);
  });
  const items = [...merged.values()];
  return {
    items,
    names: items.map((item) => item.name),
    count: items.reduce((sum, item) => sum + item.count, 0),
    identical: items.length === 1,
    hasCentreCabinets: items.some((item) => item.centreCabinets),
  };
};

const parseSubwoofers = (list) => {
  const groups = [];
  (Array.isArray(list) ? list : []).forEach((value) => {
    const text = String(value ?? '').trim();
    if (!text) return;
    // One schedule entry may state both sides:
    // "SUB4-12 × 2 (front), SUB4-12 × 2 (rear)". Each stated side is its own
    // group, so the quantity is read as four cabinets, not one product whose
    // name carries the side in brackets.
    const sided = [...text.matchAll(/([^,]+?)\s*\((front|rear)\)/gi)];
    if (sided.length) {
      sided.forEach((match) => {
        const model = parseProductEntry(match[1]);
        if (model) groups.push({ side: match[2].toLowerCase(), models: [model] });
      });
      return;
    }
    const models = text.split(/,\s*/).map(parseProductEntry).filter(Boolean);
    if (models.length) groups.push({ side: null, models });
  });
  const merged = new Map();
  groups.forEach((group) => group.models.forEach((model) => {
    merged.set(model.name, (merged.get(model.name) || 0) + model.count);
  }));
  const items = [...merged.entries()].map(([name, count]) => ({ name, count }));
  return {
    groups,
    items,
    names: items.map((item) => item.name),
    count: items.reduce((sum, item) => sum + item.count, 0),
    identical: items.length === 1,
  };
};

const abfuserQuantity = (list) => {
  const text = (Array.isArray(list) ? list : []).join(' ');
  const match = text.match(/×\s*(\d+)/);
  return match ? Number(match[1]) : 0;
};

/**
 * The report's product schedule names its layers `subwoofers` and
 * `acoustic_treatment` (PRODUCTS_SELECTED_ROWS), while the justification
 * authority speaks of `subs` and `acousticTreatment`. Both names are read here,
 * in one place, so a schedule key can never silently yield no products: a
 * missing layer would otherwise state nothing at all on a bass page.
 */
const LAYER_KEYS = Object.freeze({
  lcr: ['lcr'],
  surrounds: ['surrounds'],
  overheads: ['overheads'],
  subs: ['subwoofers', 'subs'],
  acousticTreatment: ['acoustic_treatment', 'acousticTreatment'],
});

/** The schedule entries stated for one layer, under any of its names. */
function layerValues(systemSummary, layer) {
  const keys = LAYER_KEYS[layer] || [layer];
  for (const key of keys) {
    const value = systemSummary?.[key];
    if (Array.isArray(value) && value.length) return value;
  }
  return [];
}

/**
 * The structured product facts of one version.
 *
 * @param {{ lcr?: string[], surrounds?: string[], overheads?: string[], subs?: string[], acousticTreatment?: string[] }} systemSummary
 *   the Products Selected strings the Technical Report prints
 */
export function buildProductFacts(systemSummary) {
  return {
    lcr: parseLayer(layerValues(systemSummary, 'lcr')),
    surrounds: parseLayer(layerValues(systemSummary, 'surrounds')),
    overheads: parseLayer(layerValues(systemSummary, 'overheads')),
    subs: parseSubwoofers(layerValues(systemSummary, 'subs')),
    treatmentQty: abfuserQuantity(layerValues(systemSummary, 'acousticTreatment')),
  };
}

/** A product schedule string stated as an Artcoustic product: "Artcoustic Q8-5 × 3". */
export const artcousticLabel = (text) => String(text ?? '')
  .replace(/(^|,\s*)(?!Artcoustic\b)(?=\S)/g, '$1Artcoustic ')
  .trim();

/** The printed product line for a set of schedule layers, each product named in full. */
export function productsLineFor(systemSummary, layers) {
  return layers
    .flatMap((layer) => layerValues(systemSummary, layer))
    .map((entry) => String(entry ?? '').trim())
    .filter((entry) => entry && entry !== 'None specified')
    .map(artcousticLabel)
    .join(' · ');
}
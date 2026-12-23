/**
 * proposalProductCatalogue.js (shared)
 * ------------------------------------
 * The Artcoustic product vocabulary used to RECOGNISE a product name in prose,
 * and the role vocabulary used to describe a layer when a specific model must
 * not be named.
 *
 * Data and wording only: it decides nothing about what is allowed. The
 * version-specific allowed list is built by proposalProductGrounding.js from the
 * frozen system authority, and this catalogue is what that list is compared
 * against.
 *
 * Matchers are derived from the app's speaker-registry keys, so a written name
 * is recognised however it is punctuated:
 *
 *   spitfire-cloud -> "Spitfire Cloud", "Spitfire-Cloud", "Cloud"
 *   q6-3           -> "Q6-3", "Q6 3"
 *   sub4-12        -> "SUB4-12", "SUB4 12"
 *
 * The longest, most specific name wins where two overlap, so "Evolve 1-1" is
 * never read as "Evolve 1".
 *
 * Pure: no React, no SDK, no writes.
 */

/** How a layer is described when no specific model may be named. */
export const GENERIC_BY_KIND = Object.freeze({
  lcr: 'the selected Artcoustic screen-wall loudspeakers',
  soundbar: 'the selected Artcoustic centre loudspeaker',
  surround: 'the selected Artcoustic surround loudspeakers',
  overhead: 'the selected Artcoustic overhead loudspeakers',
  subwoofer: 'the selected subwoofer system',
  treatment: 'the specified acoustic treatment',
  any: 'the selected Artcoustic loudspeakers',
});

/** How a layer is described when its one selected model is known. */
export const NAMED_PHRASES = Object.freeze({
  lcr: (name) => `the ${name} screen stage`,
  soundbar: (name) => `the ${name} centre loudspeaker`,
  surround: (name) => `the ${name} surround loudspeakers`,
  overhead: (name) => `${name} loudspeakers`,
  subwoofer: (name) => `the ${name} subwoofer system`,
  treatment: (name) => `the ${name} acoustic treatment`,
  any: (name) => `${name} loudspeakers`,
});

/** The layers a design can have, in the order a sentence lists them. */
export const ROLE_ORDER = Object.freeze(['lcr', 'soundbar', 'surround', 'overhead', 'subwoofer', 'treatment']);

/** The layers that are loudspeakers, for compound role wording. */
export const LOUDSPEAKER_ROLES = Object.freeze(['lcr', 'soundbar', 'surround', 'overhead']);

/** The everyday name of each layer, for compound role wording. */
export const ROLE_NOUNS = Object.freeze({
  lcr: 'screen',
  soundbar: 'centre',
  surround: 'surround',
  overhead: 'overhead',
  subwoofer: 'subwoofer',
  treatment: 'acoustic treatment',
});

/** A generic description of a layer, whatever model it holds. */
export const genericPhrase = (role) => GENERIC_BY_KIND[role] || GENERIC_BY_KIND.any;

/** How a sentence's own words reveal which layers it is talking about. */
export const ROLE_KEYWORDS = Object.freeze([
  { role: 'lcr', pattern: /(screen|front stage|lcr|left[\s-]?cent|centre channel|soundstage|main channel)/i },
  { role: 'soundbar', pattern: /(soundbar|sound bar)/i },
  { role: 'surround', pattern: /(surround|side channel|side wall|rear channel|around the seat|behind the seat)/i },
  { role: 'overhead', pattern: /(overhead|height|ceiling|atmos|above the seat|upper layer)/i },
  { role: 'subwoofer', pattern: /(subwoofer|sub[\s-]?bass|low[\s-]frequency|\bbass\b|lfe|extension below)/i },
  { role: 'treatment', pattern: /(abfuser|acoustic treatment|absorption)/i },
]);

/**
 * The Artcoustic products the app can specify, keyed as the registry keys them.
 *
 * `array: true` records the manufacturer-confirmed array classification, which is
 * a PRODUCT FACT and lives here, once, beside the product it belongs to. Exactly
 * seven current models carry it: the EVOLVE 4-2, EVOLVE 6-3 and EVOLVE 8-4, and
 * the Spitfire Q 4-3, Q 6-3, Q 4-5 and Q 8-5. Every other model is non-array.
 *
 * The flag is stated, never derived: no model inherits it from its family, its
 * naming pattern, its driver count, its cabinet size or an appearance, and a
 * product added later is non-array until the manufacturer confirms otherwise.
 * Nothing here changes acoustics, directivity, SPL, RP22 or any published result.
 */
export const PRODUCT_CATALOGUE = Object.freeze([
  { key: 'q4-3', label: 'Q4-3', family: 'spitfire', kind: 'lcr', array: true },
  { key: 'q6-3', label: 'Q6-3', family: 'spitfire', kind: 'lcr', array: true },
  { key: 'q4-5', label: 'Q4-5', family: 'spitfire', kind: 'lcr', array: true },
  { key: 'q8-5', label: 'Q8-5', family: 'spitfire', kind: 'lcr', array: true },
  { key: 'mikro', label: 'Mikro', family: 'mikro', kind: 'overhead' },
  { key: 'architect-mikro', label: 'Architect Mikro', family: 'architect', kind: 'overhead' },
  { key: 'evolve-1', label: 'Evolve 1', family: 'evolve', kind: 'surround' },
  { key: 'evolve-1-1', label: 'Evolve 1-1', family: 'evolve', kind: 'surround' },
  { key: 'sl-evolve-1-1', label: 'SL Evolve 1-1', family: 'evolve', kind: 'surround' },
  { key: 'evolve-2-1', label: 'Evolve 2-1', family: 'evolve', kind: 'surround' },
  { key: 'evolve-3-1', label: 'Evolve 3-1', family: 'evolve', kind: 'surround' },
  { key: 'evolve-4-2', label: 'Evolve 4-2', family: 'evolve', kind: 'surround', array: true },
  { key: 'evolve-6-3', label: 'Evolve 6-3', family: 'evolve', kind: 'surround', array: true },
  { key: 'evolve-8-4', label: 'Evolve 8-4', family: 'evolve', kind: 'surround', array: true },
  { key: 'architect-2-1', label: 'Architect 2-1', family: 'architect', kind: 'overhead' },
  { key: 'architect-4-2-mk2', label: 'Architect 4-2 MkII', family: 'architect', kind: 'overhead', aliases: ['architect 4-2 mk2', 'architect 4.2 mkii', 'architect 4-2 mkii', 'architect 4-2 mk ii'] },
  { key: 'spitfire-cloud', label: 'Spitfire Cloud', family: 'spitfire', kind: 'overhead', aliases: ['cloud'] },
  { key: 'architect-4-2', label: 'Architect 4-2', family: 'architect', kind: 'overhead' },
  { key: 'architect-pas2-2', label: 'Architect PAS2-2', family: 'architect', kind: 'overhead' },
  { key: 'c-1', label: 'C-1', family: 'soundbar', kind: 'soundbar' },
  { key: 'c4-1', label: 'C4-1', family: 'soundbar', kind: 'soundbar' },
  { key: 'multi-lcr', label: 'Multi LCR', family: 'soundbar', kind: 'soundbar' },
  { key: 'multi-mono', label: 'Multi Mono', family: 'soundbar', kind: 'soundbar' },
  { key: 'hspl-lcr', label: 'HSPL LCR', family: 'soundbar', kind: 'soundbar' },
  { key: 'hspl-mono', label: 'HSPL Mono', family: 'soundbar', kind: 'soundbar' },
  { key: 'sub2-12', label: 'SUB2-12', family: 'subwoofer', kind: 'subwoofer' },
  { key: 'sub3-12', label: 'SUB3-12', family: 'subwoofer', kind: 'subwoofer' },
  { key: 'sub4-12', label: 'SUB4-12', family: 'subwoofer', kind: 'subwoofer' },
  { key: 'abfuser', label: 'Abfuser', family: 'abfuser', kind: 'treatment' },
]);

/**
 * Earlier Artcoustic product names a writer may reach for from memory. They are
 * never selected in a current version, so naming one is always ungrounded.
 */
export const LEGACY_PRODUCT_NAMES = Object.freeze([
  { key: 'spitfire-a6', label: 'Spitfire A6', family: 'spitfire', kind: 'lcr' },
  { key: 'spitfire-a4', label: 'Spitfire A4', family: 'spitfire', kind: 'lcr' },
  { key: 'diablo', label: 'Diablo', family: 'spitfire', kind: 'lcr' },
]);

/**
 * A bare family word. It is judged against the version's own products: "Spitfire"
 * is grounded when the version has a Spitfire product, and ungrounded when it
 * does not. Only distinctive product-line words appear here.
 */
export const PRODUCT_FAMILY_WORDS = Object.freeze([
  { family: 'spitfire', label: 'Spitfire', pattern: /\bspitfire\b/i },
  { family: 'evolve', label: 'Evolve', pattern: /\bevolve\b/i },
  { family: 'architect', label: 'Architect', pattern: /\barchitect\b/i },
  { family: 'mikro', label: 'Mikro', pattern: /\bmikro\b/i },
  { family: 'abfuser', label: 'Abfuser', pattern: /\babfuser\b/i },
]);

const escapeRegExp = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * A matcher built from the key: word boundaries at both ends, any separator
 * between the parts, plus the declared aliases.
 */
function namePattern(product) {
  // A letter prefix glued to its number ("q4", "sub2") is one product token whose
  // separator is optional, so "Spitfire Q 4-3", "Spitfire Q4-3" and "Q4-3" all
  // resolve to the same product, and "SUB 2-12" to SUB2-12. The product set never
  // changes: only the spacing a written name may use.
  const parts = String(product.key).split('-').flatMap((part) => {
    const split = /^([a-z]+)(\d+)$/i.exec(part);
    return split ? [escapeRegExp(split[1]), escapeRegExp(split[2])] : [escapeRegExp(part)];
  });
  const forms = [
    parts.join('[\\s\\-_]*'),
    ...(product.aliases || []).map((alias) => escapeRegExp(alias).replace(/\\?\s+/g, '[\\s\\-_]+')),
  ];
  return new RegExp(`\\b(?:${forms.join('|')})\\b`, 'i');
}

/** Every recognised product name, with its matcher. */
export const CATALOGUE_ALL = Object.freeze([...PRODUCT_CATALOGUE, ...LEGACY_PRODUCT_NAMES].map((product) => ({
  ...product,
  pattern: namePattern(product),
})));

/** A loose matcher for an authority string that is not a catalogue product. */
export function rawNamePattern(name) {
  const parts = String(name).trim().split(/[\s\-_/×]+/).filter(Boolean).map(escapeRegExp);
  return parts.length > 1 ? new RegExp(`\\b${parts.join('[\\s\\-_]*')}\\b`, 'i') : null;
}

/**
 * Every recognised product name in a text, with its position. Where two names
 * overlap, the longest and most specific one is kept, so "Evolve 1-1" is read as
 * one product rather than as "Evolve 1".
 *
 * A trailing possessive is included in the match, so a removed name takes its
 * "'s" with it.
 *
 * @returns {Array<{ product: object, start: number, end: number, text: string, possessive: boolean }>}
 */
export function findProductMatches(text) {
  const source = String(text || '');
  if (!source) return [];
  const found = [];

  for (const product of CATALOGUE_ALL) {
    const pattern = new RegExp(`${product.pattern.source}(?:['’]s)?`, 'gi');
    let match = pattern.exec(source);
    while (match) {
      found.push({
        product,
        start: match.index,
        end: match.index + match[0].length,
        text: match[0],
        possessive: /['’]s$/.test(match[0]),
      });
      if (pattern.lastIndex <= match.index) pattern.lastIndex = match.index + 1;
      match = pattern.exec(source);
    }
  }

  // Longest name first, then earliest: an overlapping shorter name is dropped.
  found.sort((a, b) => (b.end - b.start) - (a.end - a.start) || a.start - b.start);
  const accepted = [];
  for (const candidate of found) {
    if (accepted.some((kept) => candidate.start < kept.end && kept.start < candidate.end)) continue;
    accepted.push(candidate);
  }
  return accepted.sort((a, b) => a.start - b.start);
}

/** The catalogue products named in a text, most specific first. */
export function catalogueProductsInText(text) {
  return findProductMatches(text).map((match) => match.product);
}

export default PRODUCT_CATALOGUE;
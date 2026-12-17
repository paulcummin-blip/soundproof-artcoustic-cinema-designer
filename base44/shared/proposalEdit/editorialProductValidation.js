/**
 * editorialProductValidation.js (shared)
 * ---------------------------------------
 * PROPOSAL-05D.1R.3 — FACTUAL PRODUCT VALIDATION OF EDITED WORDING.
 *
 * WHY THIS EXISTS. The writer validator recognises a product by a model-shaped
 * token ("SUB3-12", "Q8-5"). A model written as a family name and a number
 * ("EVOLVE 4-2") carries no such token, so naming a different one ("EVOLVE 2-1")
 * was never read as a product at all, and a changed quantity or role was only
 * judged where the pack happened to list the name. This module reads what the
 * wording CLAIMS about the specified system, whatever the name's punctuation:
 *
 *   WHICH PRODUCT   a recognised Artcoustic product the design does not specify.
 *   WHICH ROLE      a product placed in a role the design does not use it for.
 *   HOW MANY        a quantity the design does not specify for that product.
 *
 * It is never a catalogue test: naming a genuine product the design DOES specify
 * is accepted, and naming no product at all asserts nothing. The dealer decides
 * how much technical detail to give; only what the wording states can conflict.
 * A product named as the alternative the sentence rejects ("rather than ...") is
 * not a claim about the specified system and is not judged.
 *
 * THE AUTHORITY is the frozen pack the proposal was written from: the printed
 * Products Selected rows, the products by layer, the role lines and the
 * subwoofer strategy. Nothing is inferred and nothing is written. An option that
 * states no recognisable product cannot be judged, so it never blocks anything.
 *
 * Pure: no React, no SDK, no runtime-specific APIs.
 */

import { findProductMatches } from '../proposalProductCatalogue.js';
import { WRITER_REJECTION, isRetiredWriterSection } from '../proposalWriter/writerContractSchema.js';
import { isRejectedAlternative, optionAliases, sentenceSpans } from '../proposalWriter/writerProductScope.js';
import { editorialQuantityViolations } from './editorialQuantityValidation.js';

const list = (value) => (Array.isArray(value) ? value : []);
const escapeRegExp = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The same text with every dash and space variant made plain, offset for offset. */
const normalise = (value) => String(value ?? '').replace(/[\u2010-\u2015\u2212]/g, '-').replace(/[\u00a0\u2007\u202f]/g, ' ');

/** The role families a loudspeaker or subwoofer can be specified for. */
const ROLE_PATTERNS = Object.freeze([
  ['wide', /\b(?:front\s+)?wides?\b/gi],
  ['surround', /\bsurrounds?\b/gi],
  ['overhead', /\b(?:overheads?|height\s+(?:channels?|loudspeakers?|speakers?)|ceiling)\b/gi],
  ['subwoofer', /\b(?:sub-?woofers?|subs)\b|\blow[\s-]frequency\b/gi],
  ['screen', /\b(?:lcr|left[\s,/&-]*(?:and\s+)?(?:centre|center)[\s,/&-]*(?:and\s+)?right|front\s+(?:stage|wall|loudspeakers?|speakers?|channels?)|screen|sound\s?bar|(?:centre|center)\s+channel|soundstage)\b|\bfront\b(?!\s+wides?)/gi],
]);

const ROLE_LABEL = Object.freeze({
  screen: 'the front stage',
  surround: 'the surrounds',
  wide: 'the wides',
  overhead: 'the overheads',
  subwoofer: 'the subwoofers',
});

/** How near a role word must stand to a product name to say what it is used for. */
const ROLE_REACH = 60;

/** Every role family a label or area names. */
function familiesIn(text) {
  const found = new Set();
  const value = normalise(text);
  for (const [family, pattern] of ROLE_PATTERNS) {
    if (new RegExp(pattern.source, 'i').test(value)) found.add(family);
  }
  return found;
}

/** Every role word in a sentence, with its place. */
function roleHits(text) {
  const hits = [];
  for (const [family, pattern] of ROLE_PATTERNS) {
    const scan = new RegExp(pattern.source, 'gi');
    let match = scan.exec(text);
    while (match) {
      hits.push({ family, index: match.index, end: match.index + match[0].length });
      if (match[0].length === 0) scan.lastIndex += 1;
      match = scan.exec(text);
    }
  }
  return hits;
}

const NUMBER_WORDS = Object.freeze({
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  single: 1, pair: 2,
});
const WORD_OF = Object.freeze(Object.fromEntries(
  Object.entries(NUMBER_WORDS).filter(([word]) => word !== 'single' && word !== 'pair').map(([word, n]) => [n, word]),
));
const sayNumber = (n) => WORD_OF[n] || String(n);

const FILLER = '(?:(?:artcoustic|identical|matching|new|dedicated|discrete|individual|front|screen|further|additional)\\s+){0,2}';
const WORD_QTY = `(\\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|a\\s+pair\\s+of|pair\\s+of|a\\s+single|single)`;
const QTY_BEFORE = new RegExp(`${WORD_QTY}\\s+${FILLER}$`, 'i');
const QTY_TIMES_BEFORE = new RegExp(`(\\d{1,3})\\s*[×x*]\\s*${FILLER}$`, 'i');
const QTY_AFTER = /^\s*(?:\(\s*)?[×x*]\s*(\d{1,3})\b/i;
/** A figure that belongs to something else ("Level 4", "seat 3", "row 2"). */
const NOT_A_COUNT = /\b(?:level|seat|seats|row|rows|option|version|page|p|l|rp)\s*$/i;

function quantityFromWord(token) {
  const text = String(token).toLowerCase().replace(/\s+/g, ' ').trim();
  if (/^\d+$/.test(text)) return Number(text);
  if (text.includes('pair')) return 2;
  if (text.includes('single')) return 1;
  return NUMBER_WORDS[text] ?? null;
}

/** The quantity a mention states: attached to it as a figure or a word, or null. */
function statedQuantity(text, start, end) {
  const after = QTY_AFTER.exec(text.slice(end, end + 14));
  if (after) return Number(after[1]);
  const before = text.slice(Math.max(0, start - 48), start);
  const times = QTY_TIMES_BEFORE.exec(before);
  if (times) return Number(times[1]);
  const worded = QTY_BEFORE.exec(before);
  if (!worded) return null;
  if (NOT_A_COUNT.test(before.slice(0, worded.index))) return null;
  return quantityFromWord(worded[1]);
}

/** A product match that is a real product name, not a stray catalogue word. */
function isProductName(match) {
  if (!match?.product) return false;
  // Treatment is a separate authority and is not a loudspeaker claim.
  if (match.product.kind === 'treatment') return false;
  // "cloud" alone is an ordinary word; only the full name is a product.
  if (match.product.key === 'spitfire-cloud' && !/spitfire/i.test(match.text)) return false;
  return true;
}

const productMatches = (text) => findProductMatches(normalise(text)).filter(isProductName);

/* ── The specified system ──────────────────────────────────────────────────── */

/**
 * One option's specified products: for each catalogue product, the name as the
 * reports print it and every row it is specified in (roles and quantity).
 */
function buildOptionSpec(option) {
  const system = option?.facts?.system || {};
  const byProduct = new Map();

  const add = (match, families, quantity) => {
    const key = match.product.key;
    const entry = byProduct.get(key) || { display: match.text.replace(/['’]s$/i, '').trim(), rows: [] };
    entry.rows.push({ families, quantity: Number.isFinite(quantity) ? quantity : null });
    byProduct.set(key, entry);
  };

  // The printed Products Selected rows: the area, and the quantity the row states.
  for (const row of list(system.products)) {
    const value = normalise(row?.value);
    const matches = productMatches(value);
    const families = familiesIn(`${row?.key || ''} ${row?.area || ''}`);
    for (const match of matches) {
      let quantity = statedQuantity(value, match.start, match.end);
      if (quantity === null && matches.length === 1) {
        const rest = value.slice(0, match.start) + ' ' + value.slice(match.end);
        const lone = /(?:^|\s)[×x*]?\s*(\d{1,3})\s*[×x*]?(?:\s|$)/.exec(rest);
        quantity = lone ? Number(lone[1]) : null;
      }
      add(match, families, quantity);
    }
  }

  // The layers the design delivers with a model, and the quantity each states.
  const byLayer = system.products_by_layer && typeof system.products_by_layer === 'object' ? system.products_by_layer : {};
  for (const [layer, rows] of Object.entries(byLayer)) {
    for (const row of list(rows)) {
      const families = familiesIn(`${layer} ${row?.role || ''}`);
      const quantity = Number(row?.quantity);
      for (const match of productMatches(row?.model)) add(match, families, Number.isFinite(quantity) ? quantity : null);
    }
  }

  // The role lines ("Front left/right: EVOLVE 4-2"): role evidence, no quantity.
  for (const line of String(system.product_roles || '').split(' · ')) {
    const [label, ...rest] = line.split(':');
    if (rest.length === 0) continue;
    for (const match of productMatches(rest.join(':'))) add(match, familiesIn(label), null);
  }

  // The subwoofer strategy: its models, and the total it states.
  const strategy = system.subwoofer_strategy || {};
  const total = Number(strategy.count);
  for (const model of list(strategy.models)) {
    for (const match of productMatches(model)) {
      add(match, new Set(['subwoofer']), Number.isFinite(total) ? total : null);
    }
  }

  return { id: option?.version_id ?? null, aliases: optionAliases(option), byProduct };
}

/** The specified system of every option in a frozen pack. */
export function packSpecifiedSystem(pack) {
  return list(pack?.options).map(buildOptionSpec);
}

/* ── Reading a mention ─────────────────────────────────────────────────────── */

/** Words that end one product's clause and begin the next one's. */
const CLAUSE_BREAK = /\b(?:and|while|whereas|plus|with|but|then|also)\b|[,;]/i;

/**
 * The role a mention is used for: the nearest role word in its own sentence that
 * belongs to it. A role word standing between two product names belongs to the
 * one it is not separated from by a clause break ("EVOLVE 4-2 across the front
 * and four EVOLVE 3-1 around the room": "front" belongs to the first).
 */
function mentionRole(span, local, localEnd, mentions) {
  const own = mentions
    .filter((m) => m.start >= span.start && m.start < span.start + span.text.length)
    .map((m) => ({ start: m.start - span.start, end: m.end - span.start }));
  const overlaps = (hit) => own.some((m) => hit.index < m.end && hit.end > m.start);
  const isThis = (m) => Boolean(m) && m.start === local && m.end === localEnd;

  let best = null;
  for (const hit of roleHits(span.text)) {
    if (overlaps(hit)) continue;
    const prev = own.filter((m) => m.end <= hit.index).sort((x, y) => y.end - x.end)[0] || null;
    const next = own.filter((m) => m.start >= hit.end).sort((x, y) => x.start - y.start)[0] || null;
    const afterThis = isThis(prev);
    const beforeThis = isThis(next);
    if (!afterThis && !beforeThis) continue;

    if (prev && next) {
      let owner;
      if (CLAUSE_BREAK.test(span.text.slice(hit.end, next.start))) owner = prev;
      else if (CLAUSE_BREAK.test(span.text.slice(prev.end, hit.index))) owner = next;
      else owner = hit.index - prev.end <= next.start - hit.end ? prev : next;
      if (!isThis(owner)) continue;
    }

    const distance = afterThis ? hit.index - localEnd : local - hit.end;
    if (distance > ROLE_REACH) continue;
    if (!best || distance < best.distance) best = { family: hit.family, distance };
  }
  return best ? best.family : null;
}

/** The options a sentence is about: those it names, otherwise every option. */
function sentenceOptions(span, specs) {
  const named = specs.filter((spec) => spec.aliases.some(
    (alias) => new RegExp(`\\b${escapeRegExp(alias)}\\b`, 'i').test(span.text),
  ));
  return named.length > 0 && !/\bboth\b/i.test(span.text) ? named : specs;
}

/** Whether one option's specification supports what a mention states. */
function judgeAgainst(spec, product, role, quantity) {
  const entry = spec.byProduct.get(product.key);
  if (!entry) return { fail: 'product' };

  const rows = role
    ? entry.rows.filter((row) => row.families.size === 0 || row.families.has(role))
    : entry.rows;
  if (rows.length === 0) return { fail: 'role', entry };

  if (quantity !== null) {
    const counted = rows.filter((row) => row.quantity !== null);
    if (counted.length > 0) {
      const total = counted.reduce((sum, row) => sum + row.quantity, 0);
      const supported = counted.some((row) => row.quantity === quantity
        // One row can state several roles at once ("Surrounds / wides"): a count
        // for one of them is a share of the row's total, never more than it.
        || (row.families.size > 1 && role && quantity >= 1 && quantity <= row.quantity))
        || (!role && quantity === total);
      if (!supported) return { fail: 'quantity', entry, counted };
    }
  }
  return { ok: true };
}

/** What a design specifies for a role, as "EVOLVE 4-2" (or several, "A and B"). */
function specifiedFor(specs, role) {
  const names = [];
  for (const spec of specs) {
    for (const entry of spec.byProduct.values()) {
      if (entry.rows.some((row) => row.families.has(role)) && !names.includes(entry.display)) names.push(entry.display);
    }
  }
  return names;
}

const joinNames = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] || '');

/** Every specified loudspeaker or subwoofer with the role it is specified for. */
function specifiedOverview(specs) {
  const parts = [];
  for (const spec of specs) {
    for (const entry of spec.byProduct.values()) {
      const roles = [...new Set(entry.rows.flatMap((row) => [...row.families]))].map((family) => ROLE_LABEL[family]).filter(Boolean);
      const part = roles.length ? `${entry.display} for ${joinNames(roles)}` : entry.display;
      if (!parts.includes(part)) parts.push(part);
    }
  }
  return parts;
}

function explain(result, { shown, role, quantity, specs }) {
  const roleLabel = role ? ROLE_LABEL[role] : null;
  if (result.fail === 'quantity') {
    const wanted = [...new Set(result.counted.map((row) => row.quantity))].map(sayNumber);
    return `The verified design specifies ${joinNames(wanted)} ${result.entry.display}${roleLabel ? ` for ${roleLabel}` : ''}, not ${sayNumber(quantity)}. Correct the quantity or remove it.`;
  }
  if (result.fail === 'role') {
    const own = [...new Set(result.entry.rows.flatMap((row) => [...row.families]))].map((family) => ROLE_LABEL[family]).filter(Boolean);
    const here = specifiedFor(specs, role);
    return `“${shown}” is specified for ${own.length ? joinNames(own) : 'a different role'}, not ${roleLabel}.${here.length ? ` The verified design specifies ${joinNames(here)} for ${roleLabel}.` : ''} Use the role the design specifies or remove the model name.`;
  }
  const here = roleLabel ? specifiedFor(specs, role) : [];
  const correct = here.length
    ? `The verified design specifies ${joinNames(here)} for ${roleLabel}.`
    : (specifiedOverview(specs).length ? `The verified design specifies ${joinNames(specifiedOverview(specs))}.` : '');
  return `“${shown}” is not specified in this design.${correct ? ` ${correct}` : ''} Use the specified model or remove the model name.`;
}

/** The normalised key a violation reports its product under, to match like with like. */
export const productToken = (value) => String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/**
 * Every factual product discrepancy the given sections state.
 *
 * @param {Object} input
 * @param {Object} input.pack — the frozen proposal evidence pack
 * @param {Array<{section: string, text: string}>} input.sections — the wording to read
 * @param {Set<string>|null} [input.only] — read only these section IDs (null: all)
 * @returns {Array<Object>} writer-shaped violations, each with a plain `explanation`
 */
export function editorialProductViolations({ pack = null, sections = [], only = null } = {}) {
  const products = productViolations({ pack, sections, only });
  // PROPOSAL-05D.5: a quantity is also judged where no model is named. A sentence
  // already refused for its product is not reported a second time for its quantity.
  const refused = new Set(products.map((finding) => `${finding.section}|${finding.sentence}`));
  const quantities = editorialQuantityViolations({ pack, sections, only })
    .filter((finding) => !refused.has(`${finding.section}|${finding.sentence}`));
  return [...products, ...quantities];
}

function productViolations({ pack = null, sections = [], only = null } = {}) {
  const specs = packSpecifiedSystem(pack);
  // Nothing to hold the wording to: no option states a recognisable product.
  if (specs.length === 0 || specs.every((spec) => spec.byProduct.size === 0)) return [];

  const found = [];
  const reported = new Set();

  for (const entry of list(sections)) {
    const id = typeof entry?.section === 'string' ? entry.section : null;
    if (id && isRetiredWriterSection(id)) continue;
    if (only && id && !only.has(id)) continue;
    const text = normalise(typeof entry?.text === 'string' ? entry.text : '');
    if (!text.trim()) continue;

    const matches = productMatches(text);
    for (const mention of matches) {
      const span = sentenceSpans(text).find((s) => mention.start >= s.start && mention.start < s.start + s.text.length);
      if (!span) continue;
      if (isRejectedAlternative({ span, start: mention.start })) continue;

      const candidates = sentenceOptions(span, specs);
      // An option that states no product cannot be judged, so nothing is claimed against it.
      if (candidates.some((spec) => spec.byProduct.size === 0)) continue;

      const role = mentionRole(span, mention.start - span.start, mention.end - span.start, matches);
      const quantity = statedQuantity(text, mention.start, mention.end);
      const results = candidates.map((spec) => judgeAgainst(spec, mention.product, role, quantity));
      if (results.some((result) => result.ok)) continue;

      const result = results.find((r) => r.fail === 'role') || results.find((r) => r.fail === 'quantity') || results[0];
      const shown = mention.text.replace(/['’]s$/i, '').trim();
      const code = result.fail === 'quantity'
        ? WRITER_REJECTION.CHANGED_PARAMETER_VALUE
        : (result.fail === 'role' ? WRITER_REJECTION.EXTRA_PRODUCT : WRITER_REJECTION.UNSELECTED_PRODUCT);
      const detail = {
        quantity: `product_quantity_not_stated_by_the_reports:${shown}`,
        role: `product_role_not_the_one_the_option_uses:${shown}`,
        product: `product_not_specified_by_the_design:${shown}`,
      }[result.fail];

      const key = `${id}|${code}|${detail}`;
      if (reported.has(key)) continue;
      reported.add(key);
      found.push({
        code,
        section: id,
        detail,
        claim_ids: [],
        sentence: span.text,
        token: shown,
        explanation: explain(result, { shown, role, quantity, specs: candidates }),
      });
    }
  }
  return found;
}

export default editorialProductViolations;
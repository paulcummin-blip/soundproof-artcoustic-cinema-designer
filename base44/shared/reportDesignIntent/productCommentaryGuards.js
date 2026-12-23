/**
 * productCommentaryGuards.js (shared, TECHNICAL REPORT ONLY)
 * ----------------------------------------------------------
 * ADI-WRITER-03B. The deterministic protections every generated product explanation
 * passes before it can be stored. Each explanation is judged alone: one refusal leaves
 * the others standing, and the report's own wording is used in its place.
 *
 * A refusal reports a rule id and never the refused wording. Existing authorities are
 * reused for the P14 protections, stock illustrations and house style.
 */
import { findProductMatches, PRODUCT_FAMILY_WORDS } from '../proposalProductCatalogue.js';
import { DIRECTIONAL_ARRAY_KEYS } from '../productSheetContext.js';
import { emDashAt, genericClaimPhrase, stockConnective } from '../proposalWriter/writerNaturalWritingRules.js';
import { commercialSectionViolations } from './commercialSectionGuards.js';

const NUMBERS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16 };
const COUNTED = new RegExp(`\\b(${Object.keys(NUMBERS).join('|')}|pair of)\\b(?:\\s+[\\w-]+){0,3}?\\s+(loudspeakers?|speakers?|subwoofers?|surrounds?|overheads?|cabinets?|channels?|positions?|seats?|rows?|drivers?|drive units?|tweeters?|woofers?)\\b`, 'gi');
const TECHNICAL = /\b(?:sensitiv\w*|coverage|dispersion|directivity|drivers?|drive units?|tweeters?|woofers?|arrays?|time[- ]aligned|power handling|bandpass|efficien\w*)\b/i;
const ARRAY = /\b(?:line )?arrays?\b|\btime[- ]aligned\b/i;
// The only array wording approved for the directional products. A line array, a time-aligned
// array and an unqualified "array" are still refused for them.
const DIRECTIONAL_ARRAY = /\b(?:(?:angled|directional),? ){1,2}(?:driver )?arrays?\b|(?<!\b(?:line|aligned) )\bdriver arrays?\b/gi;
const COMPACT = /\b(?:compact|shallow|slim\w*|discreet\w*|small footprint|flush|recessed|unobtrusive)\b/i;
const CAPABILITY = /\b(?:sensitiv\w*|output|coverage|dispersion|arrays?|extension|distance|positions?|deployment|aim\w*)\b/i;
const DENIED = /\b(?:not|below|short of|falls? short|without reaching)\b/i;

/** Wording that is refused whatever the subject. */
const REFUSED = [
  ['figure_or_code', /\d|%|\b(?:RP22|decibels?|hertz|watts?|millimetres?|centimetres?|metres?|inch(?:es)?|degrees?)\b/i],
  ['performance_level', /\blevel (?:one|two|three|four)\b/i],
  ['product_comparison', /\b(?:better|superior|outperform\w*|stronger|louder|more (?:capable|powerful|expensive)|best|unrivalled|unmatched|class[- ]leading|flagship)\b|\b(?:smaller|larger|lesser|bigger|cheaper|different|other|alternative|another|lower) (?:model|loudspeaker|speaker|subwoofer|product|cabinet)s?\b|\bwould (?:have|not|struggle|fall)\b/i],
  ['promise_or_absolute', /\b(?:guarantee\w*|ensur\w*|perfect\w*|flawless\w*|always|never|eliminat\w*|effortless\w*|ultimate|identical (?:sound|tone|timbre|performance))\b/i],
  ['room_wide_claim', /\b(?:every|each|all|any) (?:of the |the )?(?:seats?|listeners?|positions?|viewers?|places?)\b|\b(?:whole|entire) (?:room|audience|seating)\b|\b(?:everywhere|everyone)\b|\bthroughout the (?:room|seating)\b/i],
  ['measured_claim', /\b(?:measured|measurements?|tested|proven|verified|certified)\b/i],
  ['stock_illustration', /\b(?:aircraft|aeroplanes?|planes?|helicopters?|rain\w*|thunder\w*|explosions?|car chase|spaceships?)\b/i],
  ['process_commentary', /\b(?:evidence|assessment|workbook|data ?sheet|software|Sound Proof|ADI|AI|published|confirmed|specification sheet)\b/i],
  ['surplus_output', /\b(?:headroom|surplus|to spare|in hand|in reserve|spare (?:output|capability|capacity|power)|EQ allowance)\b/i],
  ['sensitivity_as_result', /\bsensitivity (?:at|reaching|arriving at) (?:the |your )?(?:reference |listening )?(?:seats?|position)\b|\bachiev\w+ (?:a |the |its )?(?:\w+ )?sensitivity\b|\bmaximum output at the\b/i],
];
const MOTIVE = /\b(?:was|were|is|are|has been|have been)? ?(?:chosen|selected|specified|picked) (?:because|at (?:your|the client's|the customer's) request|to (?:satisfy|please))\b|\bwe (?:chose|selected|wanted)\b/i;
const PREFERENCE = /\b(?:your?|the client|the customer|the family)(?:'s)? (?:asked|want\w*|request\w*|prefer\w*|wish\w*|priorit\w*)\b/i;
const ACHIEVED = /\b(?:achiev\w*|meets?|meeting|reach\w*|satisf\w*|fulfil\w*|well suited|suits?|suitable|ideal|delivers?|capable of|comfortabl\w*|requirement|required)\b/i;
const SEATING_WIDE = /\b(?:across|around|over) (?:the |all )?(?:seat\w*|audience|listening area|rows?)\b|\b(?:both|all) rows\b/i;

const sentencesOf = (text) => String(text).split(/(?<=[.!?])\s+/).map((part) => part.trim()).filter(Boolean);
const wordsOf = (text) => new Set(String(text).toLowerCase().match(/[a-z]{4,}/g) || []);
function overlap(left, right) {
  const a = wordsOf(left); const b = wordsOf(right);
  const shared = [...a].filter((word) => b.has(word)).length;
  return a.size && b.size ? shared / Math.min(a.size, b.size) : 0;
}

/** The installed entries of a subject, each with the catalogue product it names. */
function installedProducts(subject) {
  return Object.values(subject.installed).flatMap((value) => String(value).split(/,\s*/)).filter(Boolean)
    .map((entry) => ({
      product: findProductMatches(entry)[0]?.product || null,
      count: Number(entry.match(/[×x]\s*(\d+)/)?.[1]) || 1,
      confirmed: !subject.unconfirmed.includes(entry),
    }));
}

/** The number-and-noun phrases that disagree with the schedule. */
function wrongCount(text, subject, installed, seats) {
  const layerTotals = Object.values(subject.installed).map((value) => String(value).split(/,\s*/)
    .reduce((sum, entry) => sum + (Number(entry.match(/[×x]\s*(\d+)/)?.[1]) || 1), 0));
  const products = new Set([...installed.map((row) => row.count), ...layerTotals, layerTotals.reduce((a, b) => a + b, 0)]);
  return [...text.matchAll(COUNTED)].some(([, word, noun]) => {
    const count = word.toLowerCase() === 'pair of' ? 2 : NUMBERS[word.toLowerCase()];
    // Driver complements are product data, printed nowhere beside this wording.
    if (/^(?:driver|drive|tweeter|woofer)/i.test(noun)) return true;
    if (/^seat/i.test(noun)) return count !== seats.count;
    if (/^row/i.test(noun)) return count > seats.rows;
    return !products.has(count);
  });
}

/**
 * The rule one explanation breaks, or null.
 *
 * @param {Object} input
 * @param {Object} input.subject - an eligible subject (productCommentaryRequest.js)
 * @param {string} input.text
 * @param {Object} input.request - the request it answered
 * @param {Array<{ key: string, text: string, claims: string[] }>} input.accepted - already accepted
 */
export function productExplanationRefusal({ subject, text, request, accepted = [] }) {
  const installed = installedProducts(subject);
  const matches = findProductMatches(text);
  // Model names carry digits of their own, so figures are read from the rest.
  const prose = matches.reduceRight((value, match) => `${value.slice(0, match.start)}model${value.slice(match.end)}`, text)
    .replace(/\bmk ?ii\b/gi, '');
  const sentences = sentencesOf(text);

  if (text.length > subject.max) return 'too_long_for_page';
  if (text.length < 40 || !/[.!?]$/.test(text) || sentences.length > 3 || /[\n*#_]/.test(text)) return 'not_finished_prose';
  if (emDashAt(text) !== null || sentences.some(stockConnective) || genericClaimPhrase(text)) return 'house_style';
  for (const [rule, pattern] of REFUSED) if (pattern.test(prose)) return rule;
  if (subject.unrelated?.test(prose)) return 'unrelated_to_subject';
  // Every commercial section's protections apply: any of them could be printed here.
  if (['subwoofer_system', 'dynamic_range', 'timbre_matching'].some((section) => commercialSectionViolations({ section, text }).length)) return 'report_protection';

  const installedKeys = new Set(installed.map((row) => row.product?.key).filter(Boolean));
  if (matches.some((match) => !installedKeys.has(match.product.key))) return 'product_not_in_this_role';
  const families = new Set(installed.map((row) => row.product?.family).filter(Boolean));
  if (PRODUCT_FAMILY_WORDS.some((entry) => entry.pattern.test(prose) && !families.has(entry.family))) return 'product_not_in_this_role';
  if (wrongCount(prose, subject, installed, request.seats)) return 'quantity_not_in_schedule';

  // A characteristic belongs to the models named, or to every installed model when none is.
  const named = new Set(matches.map((match) => match.product.key));
  const described = named.size ? installed.filter((row) => named.has(row.product?.key)) : installed;
  if (TECHNICAL.test(prose) && described.some((row) => !row.confirmed)) return 'unconfirmed_product_characteristic';
  const otherArray = ARRAY.test(prose.replace(DIRECTIONAL_ARRAY, ''));
  if (ARRAY.test(prose) && !described.every((row) => row.product?.array === true
    || (!otherArray && DIRECTIONAL_ARRAY_KEYS.has(row.product?.key)))) return 'not_an_array_product';
  if (/time[- ]aligned/i.test(prose) && !described.every((row) => row.product?.family === 'evolve')) return 'not_an_array_product';

  if (MOTIVE.test(prose) && !request.hasDirection) return 'invented_motive';
  if (PREFERENCE.test(prose) && !request.hasBrief) return 'invented_preference';
  if (COMPACT.test(prose) && !CAPABILITY.test(prose) && !request.hasDirection) return 'compactness_alone';
  if (subject.below && sentencesOf(prose).some((line) => ACHIEVED.test(line) && !DENIED.test(line))) return 'shortfall_concealed';
  if (subject.reference && SEATING_WIDE.test(prose)) return 'wrong_seat_scope';

  const said = [...Object.values(request.narrative || {}), ...accepted.map((entry) => entry.text)].flatMap((value) => sentencesOf(value || ''));
  if (sentences.some((line) => said.some((other) => overlap(line, other) >= 0.7))) return 'repeats_existing_wording';
  const claims = productClaims({ subject, text });
  if (accepted.some((entry) => entry.claims.some((claim) => claims.includes(claim)))) return 'repeats_product_rationale';
  const opening = (value) => value.toLowerCase().split(/\s+/).slice(0, 3).join(' ');
  if (accepted.some((entry) => opening(entry.text) === opening(text))) return 'repeated_opening';
  return null;
}

/** Which product capabilities an explanation spends, so each is explained once. */
export function productClaims({ subject, text }) {
  const models = findProductMatches(text).map((match) => match.product.key);
  const owners = models.length ? [...new Set(models)] : installedProducts(subject).map((row) => row.product?.key).filter(Boolean);
  return [['array', ARRAY], ['sensitivity', /\bsensitiv/i], ['coverage', /\b(?:coverage|dispersion|directivity)\b/i], ['compact', COMPACT]]
    .filter(([, pattern]) => pattern.test(text))
    .flatMap(([claim]) => owners.map((model) => `${model}:${claim}`));
}

export default productExplanationRefusal;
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
import { publishedLevelNumber, variesBetweenSeats } from './productCommentarySubjects.js';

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
// REPORT-10. A person's own reason needs a record of that reason. A stated reason that is
// the product's own confirmed capability is suitability, and needs none.
const PERSONAL_MOTIVE = /\b(?:chosen|selected|specified|picked) (?:at (?:your|the client's|the customer's) request|to (?:satisfy|please))\b|\bwe (?:chose|selected|wanted)\b/i;
const STATED_REASON = /\b(?:chosen|selected|specified|picked) because\b(.*)/i;
const PEOPLE = /\b(?:you|your|clients?|customers?|family|we|us|our|designers?|installers?|dealers?)\b/i;
const CONSISTENT = /\b(?:consisten\w*|evenly|evenness|even (?:bass|tone|response|level|balance)|uniform\w*|balanced|similar\w*|well matched|the same)\b/i;
const VARIES = /\b(?:var(?:y|ies|iation|iations)|differs?|different|less|not|cannot|rather than)\b/i;
const SCREEN_NAMED = /\b(?:screen|front) (?:loud)?speakers?\b|\bacross the (?:screen|front)\b/i;
// P12/P13 describe output. Quiet dialogue is a valid point of contrast,
// but a claim of intelligibility or an explanation based on dispersion is not.
const OTHER_OUTPUT_CLAIM = /\b(?:dispersion|coverage|directivity|intelligib\w*|(?:clear\w*|crisp\w*|understandable)\s+(?:speech|dialogue|voices?)|(?:speech|dialogue|voices?)\s+(?:(?:is|stays?|remains?|sounds?)\s+)?(?:clear\w*|clarity|crisp\w*|easy to (?:hear|follow|understand)))\b/i;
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

// Words any cinema sentence shares, so they never show that a reason was recorded.
const COMMON = /^(?:loudsp|speake|surrou|overhe|subwoo|screen|cinema|room|design|system|model|produc|instal|client|custom|family|recomm|sugges|chose|select|specif|want|ask|becaus|should|would|this|that|these|those|their|there|where|which|with|from|your|have|they|them|here|listen|positi)/;
const stems = (text) => new Set([...wordsOf(text)].map((word) => word.replace(/s$/, '').slice(0, 6)).filter((word) => !COMMON.test(word)));
/** Whether one recorded statement shares enough substance to be what a sentence refers to. */
function recorded(line, statements) {
  const said = stems(line);
  return statements.some((statement) => [...stems(statement)].filter((word) => said.has(word)).length >= 2);
}

/** The words that give a reason neither recorded nor the product's own confirmed capability. */
function unsupportedMotive(lines, described, request) {
  for (const line of lines) {
    if (recorded(line, request.reasons)) continue;
    const personal = line.match(PERSONAL_MOTIVE);
    if (personal) return personal[0];
    const [stated, reason] = line.match(STATED_REASON) || [];
    if (stated && (PEOPLE.test(reason) || !CAPABILITY.test(reason) || described.some((row) => !row.confirmed))) return stated.slice(0, -reason.length || undefined);
  }
  return null;
}

/** A claim that seats compare well where the published seat results say otherwise. */
function overstatedConsistency(lines, subject) {
  const level = (row, seats) => publishedLevelNumber(row.seat_results?.[seats] ?? row.level);
  const mixed = subject.results.length > 1 && !variesBetweenSeats(subject);
  // A combined subject may still speak for its screen loudspeakers where only the others vary.
  const claimed = lines.filter((line) => CONSISTENT.test(line) && !VARIES.test(line) && !(mixed && SCREEN_NAMED.test(line)));
  if (!claimed.length) return [];
  const uneven = subject.results.some((row) => level(row, 'primary') > level(row, 'secondary'));
  const primaryHolds = subject.results.every((row) => level(row, 'primary') > 1);
  if (uneven && primaryHolds) return claimed.every((line) => /\bprimary\b/i.test(line)) ? [] : ['wrong_seat_scope'];
  return subject.results.some((row) => level(row, 'all') <= 1) ? ['variation_concealed'] : [];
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
 * The rules a passage may break and still be worth one correction: how it is worded,
 * whose reason it gives or which subject it strays into. A wrong product, role, quantity,
 * characteristic, seat scope, comparison, promise or result is never handed back, and
 * neither is a point the report already makes. Figures and levels are here because this
 * wording may state none, right or wrong: the only correction is to remove it.
 */
export const CORRECTABLE = Object.freeze({
  too_long_for_page: 'It is longer than the space allows. Shorten it to well within the character limit.',
  not_finished_prose: 'It is not one to three finished sentences of plain prose.',
  house_style: 'It uses a stock phrase, a stock connective or an em dash.',
  figure_or_code: 'It states a figure, unit or parameter code. Remove it. The result is printed beside your words.',
  performance_level: 'It names a performance level. Remove it. The level is printed beside your words.',
  stock_illustration: 'It uses a stock film scene.',
  process_commentary: 'It mentions evidence, assessment, software or writing.',
  unrelated_to_subject: 'It brings in something this subject does not assess. Keep only what bears on what the subject assesses.',
  invented_motive: 'It gives a personal reason for the choice that nobody recorded. Explain instead why the product suits its role, listening distance and published result.',
  repeated_opening: 'It opens like another explanation in the same report. Open it differently.',
});

/**
 * Every rule one explanation breaks, in order. An empty list means it is accepted.
 *
 * @param {Object} input
 * @param {Object} input.subject - an eligible subject (productCommentaryRequest.js)
 * @param {string} input.text
 * @param {Object} input.request - the request it answered
 * @param {Array<{ key: string, text: string, claims: string[] }>} input.accepted - already accepted
 * @returns {Array<{ rule: string, trigger: string|null }>} `trigger` is the word or short
 *   phrase a pattern matched, for the administrator's record only
 */
export function productExplanationRefusals({ subject, text, request, accepted = [] }) {
  const installed = installedProducts(subject);
  const matches = findProductMatches(text);
  // Model names carry digits of their own, so figures are read from the rest.
  const prose = matches.reduceRight((value, match) => `${value.slice(0, match.start)}model${value.slice(match.end)}`, text)
    .replace(/\bmk ?ii\b/gi, '');
  const sentences = sentencesOf(text);
  const proseLines = sentencesOf(prose);
  const found = [];
  const refuse = (rule, trigger = null) => { found.push({ rule, trigger: trigger ? trigger.trim().slice(0, 40) : null }); };

  if (text.length > subject.max) refuse('too_long_for_page');
  if (text.length < 40 || !/[.!?]$/.test(text) || sentences.length > 3 || /[\n*#_]/.test(text)) refuse('not_finished_prose');
  if (emDashAt(text) !== null || sentences.some(stockConnective) || genericClaimPhrase(text)) refuse('house_style');
  for (const [rule, pattern] of REFUSED) {
    const match = prose.match(pattern);
    if (match) refuse(rule, match[0]);
  }
  const output = subject.parameters.some(id => id === 12 || id === 13);
  const strayed = output ? prose.match(OTHER_OUTPUT_CLAIM) : subject.unrelated && prose.match(subject.unrelated);
  if (strayed) refuse('unrelated_to_subject', strayed[0]);
  // Every commercial section's protections apply: any of them could be printed here.
  if (['subwoofer_system', 'dynamic_range', 'timbre_matching'].some((section) => commercialSectionViolations({ section, text }).length)) refuse('report_protection');

  const installedKeys = new Set(installed.map((row) => row.product?.key).filter(Boolean));
  const families = new Set(installed.map((row) => row.product?.family).filter(Boolean));
  if (matches.some((match) => !installedKeys.has(match.product.key))
    || PRODUCT_FAMILY_WORDS.some((entry) => entry.pattern.test(prose) && !families.has(entry.family))) refuse('product_not_in_this_role');
  if (wrongCount(prose, subject, installed, request.seats)) refuse('quantity_not_in_schedule');

  // A characteristic belongs to the models named, or to every installed model when none is.
  const named = new Set(matches.map((match) => match.product.key));
  const described = named.size ? installed.filter((row) => named.has(row.product?.key)) : installed;
  if (TECHNICAL.test(prose) && described.some((row) => !row.confirmed)) refuse('unconfirmed_product_characteristic');
  const otherArray = ARRAY.test(prose.replace(DIRECTIONAL_ARRAY, ''));
  const arrayAllowed = described.every((row) => row.product?.array === true
    || (!otherArray && DIRECTIONAL_ARRAY_KEYS.has(row.product?.key)));
  if ((ARRAY.test(prose) && !arrayAllowed)
    || (/time[- ]aligned/i.test(prose) && !described.every((row) => row.product?.family === 'evolve'))) refuse('not_an_array_product');

  const motive = unsupportedMotive(proseLines, described, request);
  if (motive) refuse('invented_motive', motive);
  const wish = proseLines.find((line) => PREFERENCE.test(line) && !recorded(line, [request.brief]));
  if (wish) refuse('invented_preference', wish.match(PREFERENCE)[0]);
  if (COMPACT.test(prose) && !CAPABILITY.test(prose) && !request.reasons.length) refuse('compactness_alone');
  if (subject.below && proseLines.some((line) => ACHIEVED.test(line) && !DENIED.test(line))) refuse('shortfall_concealed');
  if (subject.reference && SEATING_WIDE.test(prose)) refuse('wrong_seat_scope', prose.match(SEATING_WIDE)[0]);
  if (subject.consistency) for (const rule of overstatedConsistency(proseLines, subject)) refuse(rule);

  const said = [...Object.values(request.narrative || {}), ...accepted.map((entry) => entry.text)].flatMap((value) => sentencesOf(value || ''));
  if (sentences.some((line) => said.some((other) => overlap(line, other) >= 0.7))) refuse('repeats_existing_wording');
  const claims = productClaims({ subject, text });
  if (accepted.some((entry) => entry.claims.some((claim) => claims.includes(claim)))) refuse('repeats_product_rationale');
  const opening = (value) => value.toLowerCase().split(/\s+/).slice(0, 3).join(' ');
  if (accepted.some((entry) => opening(entry.text) === opening(text))) refuse('repeated_opening');
  return found;
}

/** The first rule one explanation breaks, or null. */
export const productExplanationRefusal = (input) => productExplanationRefusals(input)[0]?.rule ?? null;

/** Which product capabilities an explanation spends, so each is explained once. */
export function productClaims({ subject, text }) {
  const models = findProductMatches(text).map((match) => match.product.key);
  const owners = models.length ? [...new Set(models)] : installedProducts(subject).map((row) => row.product?.key).filter(Boolean);
  return [['array', ARRAY], ['sensitivity', /\bsensitiv/i], ['coverage', /\b(?:coverage|dispersion|directivity)\b/i], ['compact', COMPACT]]
    .filter(([, pattern]) => pattern.test(text))
    .flatMap(([claim]) => owners.map((model) => `${model}:${claim}`));
}

export default productExplanationRefusal;
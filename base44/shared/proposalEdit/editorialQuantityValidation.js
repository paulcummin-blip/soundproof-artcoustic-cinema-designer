/**
 * editorialQuantityValidation.js (shared)
 * ----------------------------------------
 * PROPOSAL-05D.5 — FACTUAL QUANTITY PROTECTION OF EDITED WORDING.
 *
 * WHY THIS EXISTS. The product validator reads a quantity only where it stands
 * beside a product MODEL NAME ("three EVOLVE 4-2"). Wording that states how many
 * subwoofers, seats or loudspeakers there are, without naming a model ("three rear
 * subwoofers", "eight seats"), asserted a quantity nothing compared with the
 * verified design. This module reads those claims whatever the wording names:
 *
 *   SUBWOOFERS   the total, and the front or rear count where the wording gives one.
 *   LOUDSPEAKERS the count of a channel group: front stage, surrounds, wides, overheads.
 *   SEATING      the total seats, the number of rows, and the seats of a row or of
 *                every row, where the wording says so.
 *
 * COMPOUND SEATING (PROPOSAL-05D.7). "Four of the seven seats in the back row" states
 * two facts, the total and the row's seats, and each is judged on its own: an accurate
 * row never hides a wrong total, nor an accurate total a wrong row. A total equal to
 * the named row's own seats reads as a genuine subset of that row and claims nothing
 * about it. A row the report's seat list cannot resolve is never judged.
 *
 * A QUANTITY IS COMPARED WITH THE PART OF THE DESIGN IT IS ABOUT. "Two rear
 * subwoofers" is compared with the rear subwoofers, never with the total; "three
 * seats in the front row" with the front row, never with the room.
 *
 * WHAT IS NEVER JUDGED. Omission asserts nothing: a quantity the wording does not
 * state cannot contradict the design. A quantity the design does not state at that
 * scope cannot be judged and is accepted. A figure the sentence offers as a goal, a
 * hypothetical, an upgrade, a client request or the alternative it rejects is not a
 * statement about the specified system and is not judged. Approximations ("at least",
 * "up to", "more than") are not exact claims and are not judged.
 *
 * THE AUTHORITY is the frozen proposal evidence pack: the printed Products Selected
 * rows (which carry each subwoofer group's side and count), the products by layer,
 * the subwoofer strategy and the seating the Visual Report states. Nothing is
 * inferred, written or recomputed; the pack and every fingerprint are only READ.
 *
 * Pure: no React, no SDK, no runtime-specific APIs.
 */

import { WRITER_REJECTION, isRetiredWriterSection } from '../proposalWriter/writerContractSchema.js';
import { isRejectedAlternative, optionAliases, sentenceSpans } from '../proposalWriter/writerProductScope.js';

const list = (value) => (Array.isArray(value) ? value : []);
const escapeRegExp = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The same text with every dash and space variant made plain, offset for offset. */
const normalise = (value) => String(value ?? '').replace(/[\u2010-\u2015\u2212]/g, '-').replace(/[\u00a0\u2007\u202f]/g, ' ');

/* ── Written quantities ────────────────────────────────────────────────────── */

const NUMBER_WORDS = Object.freeze([
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty',
]);
const WORD_VALUE = Object.freeze(Object.fromEntries(NUMBER_WORDS.map((word, index) => [word, index])));
const say = (n) => NUMBER_WORDS[n] ?? String(n);

const WORD_SOURCE = NUMBER_WORDS.slice(1).join('|');
/** A quantity as a figure or as ordinary written words. */
const QTY = `(?:\\d{1,3}|${WORD_SOURCE}|a\\s+single|a\\s+pair\\s+of|a\\s+pair|pair\\s+of|single)`;
/** Not the tail of a model name, a decimal, a range or a multiplier. */
const LB = '(?<![\\w.+/×*-])';

function quantityOf(token) {
  const text = String(token).toLowerCase().replace(/\s+/g, ' ').trim();
  if (/^\d+$/.test(text)) return Number(text);
  if (text.includes('pair')) return 2;
  if (text.includes('single')) return 1;
  return WORD_VALUE[text] ?? null;
}

const plural = (n, noun) => `${say(n)} ${noun}${n === 1 ? '' : 's'}`;
const counted = (n, noun) => (n === 0 ? `no ${noun}s` : plural(n, noun));

/* ── The specified design ──────────────────────────────────────────────────── */

const sideOf = (text) => {
  const value = String(text || '').toLowerCase();
  if (/\bfront\b/.test(value) && !/\b(?:rear|back)\b/.test(value)) return 'front';
  if (/\b(?:rear|back)\b/.test(value) && !/\bfront\b/.test(value)) return 'rear';
  return null;
};

/**
 * One printed Products Selected row as its entries: each carries its quantity (a
 * product printed without "× N" is one) and the side or position it states.
 */
function rowEntries(value) {
  return String(value || '')
    .split(/\s*,\s*(?![^()]*\))/)
    .map((segment) => segment.trim())
    .filter((segment) => segment && !/^none specified$/i.test(segment))
    .map((segment) => {
      const times = /(?:×|(?:^|\s)[x*])\s*(\d{1,3})\b/i.exec(segment);
      const position = /\(([^)]*)\)\s*$/.exec(segment);
      return { quantity: times ? Number(times[1]) : 1, position: position ? position[1] : null };
    });
}

/** The entries of a layer: its printed row, else the layer the report froze beside it. */
function layerEntries(system, key, areaPattern) {
  const rows = list(system.products).filter((row) => row?.key === key || areaPattern.test(String(row?.area || '')));
  const printed = rows.flatMap((row) => rowEntries(row?.value));
  if (printed.length > 0) return { entries: printed, areas: rows.map((row) => String(row?.area || '')) };
  const layer = system.products_by_layer && typeof system.products_by_layer === 'object' ? system.products_by_layer[key] : null;
  const framed = list(layer)
    .filter((row) => Number.isFinite(Number(row?.quantity)))
    .map((row) => ({ quantity: Number(row.quantity), position: row?.position ?? null }));
  return { entries: framed, areas: [] };
}

const sum = (entries) => entries.reduce((total, entry) => total + entry.quantity, 0);

function subwooferSpec(system) {
  const { entries } = layerEntries(system, 'subwoofers', /sub-?woofer/i);
  const totals = new Set();
  if (entries.length > 0) totals.add(sum(entries));
  for (const stated of [system.subwoofer_strategy?.count, system.channel_layout?.subwoofer_count]) {
    if (stated !== null && stated !== undefined && Number.isFinite(Number(stated))) totals.add(Number(stated));
  }
  if (totals.size === 0) return null;

  const sides = entries.map((entry) => sideOf(entry.position));
  const sidesKnown = entries.length > 0 && sides.every(Boolean);
  const bySide = (side) => sum(entries.filter((entry, index) => sides[index] === side));
  return { totals, sidesKnown, front: sidesKnown ? bySide('front') : null, rear: sidesKnown ? bySide('rear') : null };
}

/** The loudspeaker count of each channel group the schedule prints. */
function groupSpecs(system) {
  const front = layerEntries(system, 'lcr', /\blcr\b/i);
  const surrounds = layerEntries(system, 'surrounds', /surround/i);
  const overheads = layerEntries(system, 'overheads', /overhead/i);
  const specs = {};
  if (front.entries.length > 0) specs.screen = { total: sum(front.entries), also: [3], label: 'front stage loudspeaker' };
  // The printed surround row also carries the wides, so a count for either is a
  // share of the row, never more than it.
  if (surrounds.entries.length > 0) {
    specs.surround = { total: sum(surrounds.entries), share: true, label: 'surround loudspeaker' };
    specs.wide = { total: sum(surrounds.entries), share: true, label: 'surround and wide loudspeaker' };
  }
  if (overheads.entries.length > 0) specs.overhead = { total: sum(overheads.entries), label: 'overhead loudspeaker' };
  return specs;
}

/** The seating the Visual Report states: the seats, the rows and the seats of each row. */
function seatingSpec(facts) {
  const seating = facts.seating || {};
  const total = Number(seating.seat_count);
  const rowCount = Number(seating.row_count);
  const spec = {
    total: Number.isFinite(total) && total > 0 ? total : null,
    rows: Number.isFinite(rowCount) && rowCount > 0 ? rowCount : null,
    perRow: null,
  };

  // A per-row count is used only where the report's own seat list is complete.
  const seats = list(seating.per_seat).map((seat) => Number(seat?.row)).filter((row) => Number.isFinite(row));
  if (spec.total !== null && seats.length === spec.total) {
    const shift = Math.min(...seats) === 0 ? 1 : 0;
    const perRow = [];
    for (const row of seats) perRow[row + shift - 1] = (perRow[row + shift - 1] || 0) + 1;
    const complete = perRow.length > 0 && Array.from(perRow, (count) => count || 0);
    if (complete) {
      spec.perRow = complete;
      if (spec.rows === null) spec.rows = complete.length;
    }
  }
  return spec;
}

function buildSpec(option) {
  const facts = option?.facts || {};
  const system = facts.system || {};
  return {
    aliases: optionAliases(option),
    sub: subwooferSpec(system),
    groups: groupSpecs(system),
    seat: seatingSpec(facts),
  };
}

/* ── Reading a claim ───────────────────────────────────────────────────────── */

const SUB = '(?:sub-?woofers?|subs)';
const SIDE = '(front|rear|back)';
const POSITIONED = '(?:(?:positioned|placed|located|installed|mounted|sited|situated)\\s+)?';
const AT = '(?:at|to|in|on|along)\\s+the';
const JOIN = '(?:,\\s*(?:and\\s+)?|and|&|\\+)';
const SUB_ADJ = '(?:front|rear|rears|back|dedicated|matching|identical|additional|further|extra|new|artcoustic|large|compact|[a-z]+\\d[\\w-]*)';
const SEAT_NOUN = '(?:seats?|seating\\s+(?:positions?|places?|spaces?))';
const SEAT_ADJ = '(?:cinema|recliner|reclining|lounge|sofa|individual|dedicated|comfortable|luxury|luxurious|plush|leather|identical|matching|premium|theatre|theater|armchair|fixed|separate|bespoke|total)';
const GROUP_ADJ = '(?:matching|matched|identical|dedicated|artcoustic|additional|further|extra|new|discrete|individual|bespoke|hidden|in-wall|[a-z]+\\d[\\w-]*)';
const ROW_WORD = '(front|first|second|third|fourth|fifth|back|rear|last)';
const ROW_NUMBER = '(\\d{1,2}|one|two|three|four|five)';
const CAPS = '(?=\\s*(?:seats?|recliners?|chairs?|sofas?|places|positions)\\b|\\s*(?:[,.;:]|$)|\\s+(?:and|with|while|which)\\b)';

const rx = (source) => new RegExp(source, 'gi');

const CLAIM_PATTERNS = Object.freeze({
  subPairSides: rx(`${LB}\\b(${QTY})\\s+${SIDE}\\s*${JOIN}\\s*(?:then\\s+)?(${QTY})\\s+${SIDE}\\b(\\s+(?:\\w+\\s+){0,2}?${SUB}\\b)?`),
  subPairAt: rx(`${LB}\\b(${QTY})\\s+(?:${SUB}\\s+)?${POSITIONED}${AT}\\s+${SIDE}\\b(?:\\s+of\\s+the\\s+room)?\\s*${JOIN}\\s*(?:with\\s+)?(${QTY})\\s+(?:${SUB}\\s+)?${POSITIONED}${AT}\\s+${SIDE}\\b`),
  sub: rx(`${LB}\\b(${QTY})\\s+((?:${SUB_ADJ}\\s+){0,3})${SUB}\\b`),
  seat: rx(`${LB}\\b(${QTY})\\s+((?:${SEAT_ADJ}\\s+){0,2})${SEAT_NOUN}\\b`),
  seatHyphen: rx(`${LB}\\b(${QTY})-seat(?:er)?s?\\b`),
  seatingFor: rx(`\\bseating\\s+for\\s+(${QTY})\\b`),
  roomSeats: rx(`\\b(?:room|cinema|space|auditorium|theatre)\\s+seats\\s+(${WORD_SOURCE})\\b`),
  rowsOf: rx(`${LB}\\b(${QTY})\\s+(?:seating\\s+)?rows?\\s+of\\s+(${QTY})\\b(?!\\s*(?:metres?|m\\b|mm|cm|db|hz))`),
  rowCount: rx(`${LB}\\b(${QTY})(?:\\s+|-)(?:seating\\s+|seat\\s+|cinema\\s+)?rows?\\b(?!\\s+of\\s+(?!(?:cinema\\s+)?(?:seat|recliner|chair|sofa)))`),
  rowHas: rx(`(?:the\\s+)?${ROW_WORD}\\s+row\\s+(?:of|has|have|holds|contains|seats|accommodates|comprises|offers|features|with)\\s+(?:(?:a\\s+total\\s+of|just|only)\\s+)?(${QTY})\\b${CAPS}`),
  numberedRowHas: rx(`\\brow\\s+${ROW_NUMBER}\\s+(?:has|holds|contains|seats|accommodates|comprises|offers)\\s+(?:(?:a\\s+total\\s+of|just|only)\\s+)?(${QTY})\\b${CAPS}`),
  group: rx(`${LB}\\b(${QTY})\\s+((?:${GROUP_ADJ}\\s+){0,3})(?:(?:(side|rear|back)\\s+)?(surround\\s+(?:loudspeakers?|speakers?|channels?)|surrounds)|((?:front|screen)\\s+(?:stage\\s+)?(?:loudspeakers?|speakers?|channels?|cabinets?)|lcr\\s+(?:loudspeakers?|speakers?|channels?))|((?:overhead|height|ceiling)\\s+(?:loudspeakers?|speakers?|channels?)|overheads)|((?:front\\s+)?wides|wide\\s+(?:loudspeakers?|speakers?|channels?)))\\b`),
});

/**
 * PROPOSAL-05D.7 — COMPOUND SEATING STATEMENTS: a subset stated beside a total
 * ("four of the seven seats in the back row"). Each states two facts, the total
 * (m) and the subset (n), and the subset is the named row's seats where a row is
 * named. Every pattern captures m, n and, where given, the row (rw word / rn number).
 */
const ROW_WORD_NC = '(?:front|first|second|third|fourth|fifth|back|rear|last)';
const ROW_NUMBER_NC = '(?:\\d{1,2}|one|two|three|four|five)';
const SEAT_PHRASE = `(?:(?:${SEAT_ADJ}\\s+){0,2})${SEAT_NOUN}`;
const BE = '(?:\\s+(?<be>are|is|sit|sits|being|located|situated|placed|positioned|found|can\\s+be\\s+found))?';
const ROW_TAIL = `(?:\\s*,?\\s*(?:in|on|across|within)\\s+(?:the\\s+)?(?:(?<rw>${ROW_WORD_NC})\\s+row|row\\s+(?<rn>${ROW_NUMBER_NC}))\\b)?`;
const ROW_VERB = '(?:accommodates|has|holds|contains|seats|comprises|offers|features)';

const COMPOUND_PATTERNS = Object.freeze({
  rowSubset: rx(`(?:(?:the\\s+)?(?<rw>${ROW_WORD_NC})\\s+row|row\\s+(?<rn>${ROW_NUMBER_NC}))\\s+${ROW_VERB}\\s+(?<n>${QTY})\\s+of\\s+(?:the\\s+)?(?<m>${QTY})\\s+${SEAT_PHRASE}`),
  whichOf: rx(`${LB}\\b(?<m>${QTY})\\s+${SEAT_PHRASE}\\s*,\\s*(?<n>${QTY})\\s+of\\s+which${BE}${ROW_TAIL}`),
  ofThe: rx(`\\bof\\s+the\\s+(?<m>${QTY})\\s+${SEAT_PHRASE}\\s*,\\s*(?<n>${QTY})\\b(?:\\s+${SEAT_PHRASE})?${BE}${ROW_TAIL}`),
  subsetOf: rx(`${LB}\\b(?<n>${QTY})\\s+of\\s+(?:the\\s+)?(?<m>${QTY})\\s+${SEAT_PHRASE}${BE}${ROW_TAIL}`),
});

/** A count of loudspeakers that names no group itself ("five loudspeakers"). */
const GENERIC_GROUP = rx(`${LB}\\b(${QTY})\\s+((?:${GROUP_ADJ}\\s+){0,3})(?:loudspeakers?|speakers?)\\b`);

/** The channel group a clause is about, where it names exactly one. */
const GROUP_CONTEXT = Object.freeze([
  ['screen', /\b(?:front\s+stage|front\s+wall|front\s+loudspeakers?|screen|lcr|soundstage|left[\s,/&-]*(?:and\s+)?(?:centre|center))\b/i],
  ['surround', /\bsurrounds?\b/i],
  ['overhead', /\b(?:overheads?|ceiling|height\s+(?:channels?|loudspeakers?|speakers?)|atmos)\b/i],
  ['wide', /\bwides?\b/i],
]);
function contextGroup(text, start) {
  let from = 0;
  for (const match of text.slice(0, start).matchAll(/[,;:.]/g)) from = match.index + 1;
  const clause = text.slice(from, start);
  const families = GROUP_CONTEXT.filter(([, pattern]) => pattern.test(clause)).map(([group]) => group);
  return families.length === 1 ? families[0] : null;
}

const TRAILING = Object.freeze({
  bothSides: new RegExp(`^[^.;]{0,30}?\\b${AT}\\s+(?:front|rear|back)\\b[^.;,]{0,12}?\\b(?:and|&|/)\\s+(?:the\\s+)?(?:rear|front|back)\\b`, 'i'),
  oneSide: new RegExp(`^\\s*,?\\s*${POSITIONED}${AT}\\s+${SIDE}\\b`, 'i'),
  seatRow: /^\s+(?:in|across|on)\s+(?:the\s+)?([a-z]+)\s+row\b/i,
  seatNumberedRow: /^\s+in\s+row\s+(\d{1,2}|one|two|three|four|five)\b/i,
});

/** A figure that belongs to something else ("Level 4", "row 2", "seat 3"). */
const NOT_A_COUNT = /\b(?:level|seat|seats|row|rows|option|version|page|p|l|rp|zone|position|group)\s*$/i;

/**
 * Wording that is not a statement about the specified system: a goal, a hypothetical,
 * an upgrade, a client request, a rejected option or an approximation.
 */
const NON_ASSERTIVE = /\b(?:if|were|could|would|might|may|should|rather\s+than|instead\s+of|as\s+opposed\s+to|compared\s+(?:with|to)|versus|whereas|unlike|without|not|never|no\s+more\s+than|at\s+least|at\s+most|up\s+to|more\s+than|fewer\s+than|less\s+than|add(?:s|ed|ing)?|upgrad\w*|expan\w*|optional|provision|aim(?:s|ed|ing)?|goal|target(?:s|ed)?|objective|intend\w*|ideal(?:ly)?|recommend\w*|suggest\w*|asked\s+for|wants?|wish\w*|request\w*|require[sd]?|requirement|need[sd]?|hope[sd]?|prefer\w*|looking\s+for|room\s+for|space\s+for)\b/i;
const CLAUSE_BREAK = /[;:]|\s(?:but|however|whereas|while|although|though)\s|\s-\s/gi;
const NON_ASSERTIVE_AFTER = /^[^.;]{0,40}?\b(?:would|could|might)\s+(?:be\s+)?(?:needed|required|necessary|added|possible)\b/i;

/** Whether the claim at `start` is stated of the actual design (not a goal or hypothetical). */
function assertsDesign(span, start, end) {
  const local = start - span.start;
  if (NOT_A_COUNT.test(span.text.slice(Math.max(0, local - 12), local))) return false;
  let from = 0;
  for (const match of span.text.slice(0, local).matchAll(CLAUSE_BREAK)) from = match.index + match[0].length;
  if (NON_ASSERTIVE.test(span.text.slice(from, local))) return false;
  if (NON_ASSERTIVE_AFTER.test(span.text.slice(end - span.start))) return false;
  return !isRejectedAlternative({ span, start });
}

const firstWord = (text) => String(text || '').trim().toLowerCase();

function rowIndex(word, rowCount) {
  const value = firstWord(word);
  if (/^\d+$/.test(value)) return Number(value);
  if (value in WORD_VALUE) return WORD_VALUE[value];
  const named = { front: 1, first: 1, second: 2, third: 3, fourth: 4, fifth: 5 }[value];
  if (named) return named;
  return ['back', 'rear', 'last'].includes(value) && rowCount ? rowCount : null;
}

const SEATS_IN_GENERAL = /\b(?:between|any|among|from|than|per|either|neither|of)\s+(?:the\s+)?$/i;
const SUB_NOUN_ONLY = new RegExp(SUB, 'i');
const OTHER_GROUP = /\b(?:surrounds?|overheads?|ceiling|wides?|height)\b/i;

/**
 * Every quantity claim one sentence states, with where it stands and what it is about.
 * A claim is { kind, scope, quantity, start, end, phrase, ... } in sentence offsets.
 */
function claimsIn(text) {
  const claims = [];
  const consumed = [];
  const free = (start) => !consumed.some((range) => start >= range[0] && start < range[1]);
  const take = (match, claim) => {
    consumed.push([match.index, match.index + match[0].length]);
    claims.push({ start: match.index, end: match.index + match[0].length, phrase: match[0].trim(), ...claim });
  };
  const scan = (name) => [...text.matchAll(new RegExp(CLAIM_PATTERNS[name].source, 'gi'))].filter((match) => free(match.index));
  const scanCompound = (name) => [...text.matchAll(new RegExp(COMPOUND_PATTERNS[name].source, 'gi'))].filter((match) => free(match.index));
  const subContext = SUB_NOUN_ONLY.test(text);

  // "one front and one rear subwoofer", "one subwoofer at the front and one at the rear"
  for (const match of scan('subPairAt')) {
    if (!subContext) continue;
    take(match, { kind: 'sub', pair: [
      { scope: sideOf(match[2]), quantity: quantityOf(match[1]) },
      { scope: sideOf(match[4]), quantity: quantityOf(match[3]) },
    ] });
  }
  for (const match of scan('subPairSides')) {
    if (!(match[5] ? true : (subContext && !OTHER_GROUP.test(text)))) continue;
    take(match, { kind: 'sub', pair: [
      { scope: sideOf(match[2]), quantity: quantityOf(match[1]) },
      { scope: sideOf(match[4]), quantity: quantityOf(match[3]) },
    ] });
  }

  for (const match of scan('sub')) {
    const side = sideOf(match[2]);
    let scope = side || 'total';
    if (!side) {
      const rest = text.slice(match.index + match[0].length, match.index + match[0].length + 70);
      if (!TRAILING.bothSides.test(rest)) {
        const one = TRAILING.oneSide.exec(rest);
        if (one) scope = sideOf(one[1]);
      }
    }
    take(match, { kind: 'sub', scope, quantity: quantityOf(match[1]) });
  }

  // Compound seating ("four of the seven seats in the back row") states the total and
  // the subset together, so it is read before any single seating quantity.
  for (const name of ['rowSubset', 'whichOf', 'ofThe', 'subsetOf']) {
    for (const match of scanCompound(name)) {
      const g = match.groups;
      take(match, {
        kind: 'compound',
        pattern: name,
        // "…seats are in the back row" makes the row a predicate: a distribution of the seats.
        predicate: Boolean(g.be),
        m: quantityOf(g.m),
        n: quantityOf(g.n),
        mText: g.m.toLowerCase(),
        nText: g.n.toLowerCase(),
        row: g.rw || g.rn || null,
        rowText: g.rw ? `${g.rw.toLowerCase()} row` : g.rn ? `row ${g.rn.toLowerCase()}` : null,
      });
    }
  }

  // Seating: rows first, so "two rows of three" is never read as a seat count.
  for (const match of scan('rowsOf')) take(match, { kind: 'rowsOf', rows: quantityOf(match[1]), each: quantityOf(match[2]) });
  for (const match of scan('rowHas')) take(match, { kind: 'rowSeats', row: match[1], quantity: quantityOf(match[2]) });
  for (const match of scan('numberedRowHas')) take(match, { kind: 'rowSeats', row: match[1], quantity: quantityOf(match[2]) });
  for (const match of scan('rowCount')) take(match, { kind: 'rowCount', quantity: quantityOf(match[1]) });

  for (const match of scan('seat')) {
    const rest = text.slice(match.index + match[0].length, match.index + match[0].length + 40);
    const named = TRAILING.seatRow.exec(rest) || TRAILING.seatNumberedRow.exec(rest);
    if (named) take(match, { kind: 'rowSeats', row: named[1], quantity: quantityOf(match[1]) });
    else take(match, { kind: 'seats', quantity: quantityOf(match[1]) });
  }
  for (const name of ['seatHyphen', 'seatingFor', 'roomSeats']) {
    for (const match of scan(name)) take(match, { kind: 'seats', quantity: quantityOf(match[1]) });
  }

  for (const match of scan('group')) {
    const group = match[4] ? 'surround' : match[5] ? 'screen' : match[6] ? 'overhead' : 'wide';
    take(match, { kind: 'group', group, quantity: quantityOf(match[1]) });
  }
  for (const match of [...text.matchAll(new RegExp(GENERIC_GROUP.source, 'gi'))].filter((m) => free(m.index))) {
    const group = contextGroup(text, match.index);
    if (group) take(match, { kind: 'group', group, quantity: quantityOf(match[1]) });
  }

  return claims.filter((claim) => {
    if (claim.pair) return claim.pair.every((part) => part.scope && part.quantity !== null);
    if (claim.kind === 'compound') {
      return claim.m !== null && claim.n !== null && claim.m > 1
        && !/\d[\s-]*$/.test(text.slice(Math.max(0, claim.start - 4), claim.start));
    }
    if (claim.kind === 'rowsOf') return claim.rows !== null && claim.each !== null;
    if (claim.quantity === null) return false;
    // The tail of a model written with a space ("Evolve 4 2 loudspeakers") is not a count.
    if (/\d[\s-]*$/.test(text.slice(Math.max(0, claim.start - 4), claim.start))) return false;
    // "from one seat to the next" and "between two seats" describe seats in general,
    // not how many the design has.
    if (['seats', 'rowSeats'].includes(claim.kind)) {
      return claim.quantity > 1 && !SEATS_IN_GENERAL.test(text.slice(Math.max(0, claim.start - 14), claim.start));
    }
    return true;
  });
}

/* ── Judging a claim ───────────────────────────────────────────────────────── */

const ok = Object.freeze({ verdict: 'ok' });
const unknown = Object.freeze({ verdict: 'unknown' });
const fail = (expected) => ({ verdict: 'fail', expected });

function describeSubwoofers(sub) {
  const [total] = [...sub.totals];
  const noun = counted(total, 'subwoofer');
  if (sub.totals.size !== 1 || !sub.sidesKnown) return `specifies ${noun}`;
  if (sub.front > 0 && sub.rear > 0) return `specifies ${noun} (${say(sub.front)} at the front and ${say(sub.rear)} at the rear)`;
  return `specifies ${noun}${sub.front > 0 ? ' at the front' : sub.rear > 0 ? ' at the rear' : ''}`;
}

function judgeSubwoofers(spec, scope, quantity) {
  const sub = spec.sub;
  if (!sub) return unknown;
  if (scope === 'total') return sub.totals.has(quantity) ? ok : fail(describeSubwoofers(sub));
  if (!sub.sidesKnown) return unknown;
  return sub[scope] === quantity ? ok : fail(`specifies ${counted(sub[scope], `${scope} subwoofer`)}`);
}

function judgeGroup(spec, group, quantity) {
  const stated = spec.groups[group];
  if (!stated) return unknown;
  if (stated.share) {
    return quantity >= 1 && quantity <= stated.total ? ok : fail(`specifies ${plural(stated.total, 'loudspeaker')} for the surrounds and wides together`);
  }
  if (quantity === stated.total || (stated.also || []).includes(quantity)) return ok;
  return fail(`specifies ${plural(stated.total, stated.label)}`);
}

function judgeSeating(spec, claim) {
  const seat = spec.seat;
  if (claim.kind === 'seats') {
    if (seat.total === null) return unknown;
    return claim.quantity === seat.total ? ok : fail(`specifies ${plural(seat.total, 'seat')}`);
  }
  if (claim.kind === 'rowCount') {
    if (seat.rows === null) return unknown;
    return claim.quantity === seat.rows ? ok : fail(`specifies ${plural(seat.rows, 'row')} of seating`);
  }
  if (claim.kind === 'rowsOf') {
    if (seat.rows !== null && claim.rows !== seat.rows) return fail(`specifies ${plural(seat.rows, 'row')} of seating`);
    if (seat.perRow) {
      return seat.perRow.every((count) => count === claim.each)
        ? ok
        : fail(`specifies ${plural(seat.total, 'seat')} in ${plural(seat.rows, 'row')}`);
    }
    if (seat.total !== null && seat.total !== claim.rows * claim.each) {
      return fail(`specifies ${plural(seat.total, 'seat')} in ${plural(seat.rows ?? claim.rows, 'row')}`);
    }
    return ok;
  }
  // The seats of one named row, judged only where the report's seat list is complete.
  if (!seat.perRow) return unknown;
  const index = rowIndex(claim.row, seat.rows);
  const actual = index ? seat.perRow[index - 1] : undefined;
  if (actual === undefined) return unknown;
  const label = /^\d+$/.test(firstWord(claim.row)) || firstWord(claim.row) in WORD_VALUE ? `row ${firstWord(claim.row)}` : `${firstWord(claim.row)} row`;
  return claim.quantity === actual ? ok : fail(`specifies ${plural(actual, 'seat')} in the ${label}`);
}

/**
 * A compound seating statement: the total (m) and the subset (n) are judged as two
 * independent facts. Where the wording names a row the report's seat list resolves,
 * a total equal to that row's own seats reads as a genuine subset of the row only
 * when the row is attached to the seats ("two of the four seats in the back row"),
 * and nothing is claimed about the row. Any sentence that distributes the cinema's
 * seats between rows judges the total against the seats of the room and the subset
 * against the named row. A subset larger than its whole is always refused.
 * A row the evidence cannot resolve is never judged.
 * Returns the facts that are wrong (empty when none is).
 */
function judgeCompound(spec, claim) {
  const seat = spec.seat;
  const counts = seat.perRow || [];
  const index = claim.row ? rowIndex(claim.row, seat.rows) : null;
  const actual = index ? counts[index - 1] : undefined;
  const fails = [];
  const totalWrong = seat.total !== null && claim.m !== seat.total;

  // A subset can never exceed the whole it is taken from, whatever the design says.
  if (claim.n > claim.m) {
    const phrase = `${claim.nText} of the ${claim.mText} seats`;
    return [{
      key: `subsetExceedsWhole:${claim.n}>${claim.m}`,
      phrase,
      explanation: `“${phrase.charAt(0).toUpperCase()}${phrase.slice(1)}” describes more seats than are available. Correct the quantities or remove them.`,
    }];
  }

  if (actual !== undefined) {
    // Only "N of the M seats in the <row>" (the row attached to the seats, no verb between)
    // describes a subset of that row. "Of the M seats, N are in the <row>", "M seats, N of
    // which are in the <row>" and "N of the M seats are in the <row>" distribute the seats
    // of the cinema, so M and N are both judged.
    const subsetOfRow = claim.pattern === 'subsetOf' && !claim.predicate;
    if (subsetOfRow && claim.m === actual) return fails;
    if (totalWrong) {
      fails.push({ key: `seats=${claim.m}`, phrase: `${claim.mText} seats`, expected: `specifies ${plural(seat.total, 'seat')}`, stated: say(claim.m) });
    }
    if (claim.n !== actual) {
      const word = firstWord(claim.row);
      const named = /^\d+$/.test(word) || word in WORD_VALUE;
      fails.push({
        key: `rowSeats:${word}=${claim.n}`,
        phrase: `${claim.nText} seats in ${named ? '' : 'the '}${claim.rowText}`,
        expected: `specifies ${plural(actual, 'seat')} in ${named ? '' : 'the '}${claim.rowText}`,
        stated: say(claim.n),
      });
    }
    return fails;
  }

  if (totalWrong && !counts.includes(claim.m)) {
    fails.push({ key: `seats=${claim.m}`, phrase: `${claim.mText} seats`, expected: `specifies ${plural(seat.total, 'seat')}`, stated: say(claim.m) });
  }
  return fails;
}

function judge(spec, claim) {
  if (claim.kind === 'sub') {
    if (claim.pair) {
      const results = claim.pair.map((part) => judgeSubwoofers(spec, part.scope, part.quantity));
      return results.find((result) => result.verdict === 'fail') || (results.every((result) => result.verdict === 'ok') ? ok : unknown);
    }
    return judgeSubwoofers(spec, claim.scope, claim.quantity);
  }
  if (claim.kind === 'group') return judgeGroup(spec, claim.group, claim.quantity);
  return judgeSeating(spec, claim);
}

/** The options a sentence is about: those it names, otherwise every option. */
function sentenceOptions(span, specs) {
  const named = specs.filter((spec) => spec.aliases.some(
    (alias) => new RegExp(`\\b${escapeRegExp(alias)}\\b`, 'i').test(span.text),
  ));
  return named.length > 0 && !/\bboth\b/i.test(span.text) ? named : specs;
}

/** The statement a claim makes, as written, for the plain explanation. */
function stated(claim) {
  if (claim.pair) return claim.pair.map((part) => `${say(part.quantity)} ${part.scope}`).join(' and ');
  if (claim.kind === 'rowsOf') return `${plural(claim.rows, 'row')} of ${say(claim.each)}`;
  return say(claim.quantity);
}

function claimScopeKey(claim) {
  if (claim.pair) return `sub:${claim.pair.map((part) => `${part.scope}=${part.quantity}`).join(',')}`;
  if (claim.kind === 'sub') return `sub:${claim.scope}=${claim.quantity}`;
  if (claim.kind === 'group') return `group:${claim.group}=${claim.quantity}`;
  if (claim.kind === 'rowsOf') return `rowsOf:${claim.rows}x${claim.each}`;
  if (claim.kind === 'rowSeats') return `rowSeats:${firstWord(claim.row)}=${claim.quantity}`;
  return `${claim.kind}=${claim.quantity}`;
}

/**
 * Every factual quantity discrepancy the given sections state.
 *
 * @param {Object} input
 * @param {Object} input.pack — the frozen proposal evidence pack
 * @param {Array<{section: string, text: string}>} input.sections — the wording to read
 * @param {Set<string>|null} [input.only] — read only these section IDs (null: all)
 * @returns {Array<Object>} writer-shaped violations, each with a plain `explanation`
 */
export function editorialQuantityViolations({ pack = null, sections = [], only = null } = {}) {
  const specs = list(pack?.options).map(buildSpec);
  if (specs.length === 0) return [];

  const found = [];
  const reported = new Set();

  for (const entry of list(sections)) {
    const id = typeof entry?.section === 'string' ? entry.section : null;
    if (id && isRetiredWriterSection(id)) continue;
    if (only && id && !only.has(id)) continue;
    const text = normalise(typeof entry?.text === 'string' ? entry.text : '');
    if (!text.trim()) continue;

    for (const span of sentenceSpans(text)) {
      const candidates = sentenceOptions(span, specs);
      for (const claim of claimsIn(span.text)) {
        if (!assertsDesign({ text: span.text, start: 0 }, claim.start, claim.end)) continue;
        if (claim.kind === 'compound') {
          const outcomes = candidates.map((spec) => judgeCompound(spec, claim));
          if (outcomes.some((facts) => facts.length === 0)) continue;
          for (const fact of outcomes[0]) {
            const detail = `quantity_not_stated_by_the_design:${fact.key}`;
            const key = `${id}|${detail}|${span.start}`;
            if (reported.has(key)) continue;
            reported.add(key);
            found.push({
              code: WRITER_REJECTION.CHANGED_PARAMETER_VALUE,
              section: id,
              detail,
              claim_ids: [],
              sentence: span.text,
              token: fact.phrase,
              explanation: fact.explanation
                || `“${fact.phrase}” does not match the verified design, which ${fact.expected}, not ${fact.stated}. Correct the quantity or remove it.`,
            });
          }
          continue;
        }
        const results = candidates.map((spec) => judge(spec, claim));
        if (results.some((result) => result.verdict !== 'fail')) continue;

        const detail = `quantity_not_stated_by_the_design:${claimScopeKey(claim)}`;
        const key = `${id}|${detail}|${span.start}`;
        if (reported.has(key)) continue;
        reported.add(key);
        found.push({
          code: WRITER_REJECTION.CHANGED_PARAMETER_VALUE,
          section: id,
          detail,
          claim_ids: [],
          sentence: span.text,
          token: claim.phrase,
          explanation: `“${claim.phrase}” does not match the verified design, which ${results[0].expected}, not ${stated(claim)}. Correct the quantity or remove it.`,
        });
      }
    }
  }
  return found;
}

export default editorialQuantityViolations;
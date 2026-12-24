// ADI-INT-02. The deterministic half of translation validation. It judges one passage
// against its English original and states every reason in plain words. An empty list passes.
import { baseLanguage, unsupportedCharacters } from './languages.js';
import { missingQuantities } from './numberWords.js';
import { changedFacts, isTranslatable } from './protectedFacts.js';

const plain = (text) => text.replace(/\[\[\/?\d+\/?\]\]/g, '');
const show = (tokens) => [...new Set(tokens)].slice(0, 6).join(', ');

/** Inline formatting must open and close in order, exactly once each. */
function formattingIntact(english, text) {
  const tags = (value) => value.match(/\[\[\/?\d+\/?\]\]/g) || [];
  if (tags(english).sort().join() !== tags(text).sort().join()) return false;
  const open = [];
  for (const tag of tags(text)) {
    if (tag.endsWith('/]]')) continue;
    if (tag.startsWith('[[/')) { if (open.pop() !== tag.replace('/', '')) return false; } else open.push(tag);
  }
  return !open.length;
}

const words = (value) => value.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
/** A term is matched on the beginning of each word, so ordinary grammatical endings pass. */
function containsTerm(text, term) {
  const present = words(text);
  return words(term).every((word) => {
    const stem = word.slice(0, Math.max(3, word.length - 2));
    return present.some((candidate) => candidate.includes(stem));
  });
}

/** The approved terms this passage uses, longest first, without terms inside a longer one. */
export function relevantTerms(english, terms) {
  let rest = plain(english);
  return Object.entries(terms || {}).sort(([a], [b]) => b.length - a.length).filter(([term]) => {
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:s|es)?(?![\\p{L}\\p{N}])`, 'giu');
    const next = rest.replace(pattern, ' ');
    if (next === rest) return false;
    rest = next;
    return true;
  });
}

export function validateTranslation({ english, text, locale, terms = {}, identities = [] }) {
  if (!text?.trim()) return ['No translation was supplied.'];
  if (!isTranslatable(english, identities)) return text === english ? [] : ['This passage is a name or a figure and stays as it is in English.'];
  const reasons = [];
  const { missing, added } = changedFacts(plain(english), plain(text), identities);
  if (missing.length) reasons.push(`Missing or changed: ${show(missing)}.`);
  if (added.length) reasons.push(`Not in the English: ${show(added)}.`);
  if (!formattingIntact(english, text)) reasons.push('The formatting markers must be kept, in order.');
  const quantities = missingQuantities(english, text, baseLanguage(locale));
  if (quantities.length) reasons.push(`Quantity not found: ${show(quantities)}.`);
  for (const [term, approved] of relevantTerms(english, terms)) {
    if (!containsTerm(text, approved)) reasons.push(`Use the approved term “${approved}” for “${term}”.`);
  }
  const from = plain(english), to = plain(text);
  if (from.length > 60 && (to.length < from.length * 0.55 || to.length > from.length * 2.2)) {
    reasons.push('The length suggests something was left out or added.');
  }
  if (words(from).length > 3 && words(from).join() === words(to).join()) reasons.push('This is still in English.');
  if (/[<>]/.test(to.replace(/[<>](?=\s?\d)/g, ''))) reasons.push('Markup is not allowed.');
  const characters = unsupportedCharacters(text, english);
  if (characters.length) reasons.push(`The document font has no character for ${characters.join(' ')}.`);
  return reasons;
}
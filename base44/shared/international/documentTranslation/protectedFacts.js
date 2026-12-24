// ADI-INT-02. The facts a translation may never change: figures and their units, prices,
// RP22 levels and parameters, products, standards, names and references. They are read from
// the English and must appear in the translation exactly, the same number of times.
import { findProductMatches } from '../../proposalProductCatalogue.js';

const UNIT = '(?:mm|cm|m²|m³|m|kHz|Hz|dBC|dBA|dB|kW|W|kg|ms|Ω|°C|°|%|"|″|\'|′)(?![\\p{L}\\p{N}])';
const NUMBER = '\\d+(?:[.,:×x]\\d+)*';
const SEGMENT = '(?=\\p{L}*\\d)[\\p{L}\\p{N}]+';
const PATTERNS = [
  /\[\[\/?\d+\/?\]\]/gu,
  /[\w.+-]+@[\w-]+\.[\w.]+|https?:\/\/\S+|www\.\S+/gu,
  /(?<![\p{L}\p{N}])(?:Powered by Artcoustic Design Intelligence|Artcoustic Design Intelligence|Sound Proof|SOUND PROOF|Artcoustic|ARTCOUSTIC|Dolby[ -]Atmos|Dolby|DTS:X|Auro-3D|CEDIA|CTA|THX|IMAX|ADI)(?![\p{L}\p{N}])/gu,
  /(?<![\p{L}\p{N}])(?:Spitfire|SPITFIRE|Evolve|EVOLVE|ARCHITECT|Mikro|MIKRO|Abfuser|ABFUSER|SUB)(?![\p{L}\p{N}])/gu,
  /(?<![\p{L}\p{N}])Levels?[ \u00a0-]\d(?![\p{L}\p{N}])/gu,
  new RegExp(`(?<![\\p{L}\\p{N}])[£€$₹]\\s?${NUMBER}`, 'gu'),
  // Model numbers and codes (RP22, P14, L3, C-1, VPL-XW7000, 4K). A word joined on by a hyphen
  // ("RP22-Parameter") is ordinary grammar in several languages, not part of the code.
  new RegExp(`(?<![\\p{L}\\p{N}])(?:\\p{L}+\\d[\\p{L}\\p{N}]*|\\p{Lu}+[./-]${SEGMENT})(?:[./-]${SEGMENT})*`, 'gu'),
  /(?<![\p{L}\p{N}.,])\d+(?!(?:st|nd|rd|th|mm|cm|m|m²|m³|kHz|Hz|dB[AC]?|kW|W|kg|ms)(?![\p{L}\p{N}]))\p{L}[\p{L}\p{N}]*/gu,
  new RegExp(`(?:(?<![\\p{L}\\p{N}])[-−+±<>≤≥~≈])?${NUMBER}(?:[\\s-]?${UNIT})?`, 'gu'),
  /(?<![\p{L}\p{N}])(?:LCR|MLP|RSP|LFE|SPL|EQ|DSP|FL|FR|FC|SL|SR|SBL|SBR|FW|NCB)(?![\p{L}\p{N}])/gu,
];

const canonical = (token) => token.replace(/[\s\u00a0]+/g, '').replace(/^(Levels?|Dolby)-/, '$1').replace(/(?<=\d)-(?=(?:mm|cm|m|kHz|Hz|dB|kW|W|kg|ms)(?:[²³AC]|$))/, '').replace(/−/g, '-').replace(/″/g, '"').replace(/′/g, "'");

function take(state, start, end) {
  state.found.push(canonical(state.text.slice(start, end)));
  state.text = state.text.slice(0, start) + '\u0000'.repeat(end - start) + state.text.slice(end);
}

function read(text, identities) {
  const state = { text, found: [] };
  for (const name of [...identities].sort((a, b) => b.length - a.length)) {
    for (let at = state.text.indexOf(name); at >= 0; at = state.text.indexOf(name)) take(state, at, at + name.length);
  }
  // Inline markers first: their digits are structure, never a figure.
  for (const [index, pattern] of PATTERNS.entries()) {
    if (index === 1) {
      // A lower-case ordinary word ("architect", "cloud") is prose, not a product.
      for (const match of findProductMatches(state.text)) {
        if (!/\d|^\p{Lu}/u.test(match.text)) continue;
        take(state, match.start, match.end - (match.possessive ? 2 : 0));
      }
    }
    for (const match of [...state.text.matchAll(pattern)]) take(state, match.index, match.index + match[0].length);
  }
  return state;
}

/** Whether any wording is left to translate once every protected fact is removed. */
export const isTranslatable = (text, identities = []) => /\p{L}{2}/u.test(read(text, identities).text);

export function protectedFacts(text, identities = []) {
  return read(text, identities).found.sort();
}

/** Facts missing from the translation, and facts it adds. */
export function changedFacts(english, text, identities = []) {
  const added = protectedFacts(text, identities);
  const missing = protectedFacts(english, identities).filter((token) => {
    const at = added.indexOf(token);
    if (at < 0) return true;
    added.splice(at, 1);
    return false;
  });
  return { missing, added };
}
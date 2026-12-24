// ADI-INT-02. The languages a translated document can be issued in. A language is listed
// only when the document font holds every character it needs, so nothing is ever set in
// a substitute face. Saving a preference for another language stays possible.
import { MASTER, locale } from '../policy.js';

export const TRANSLATION_LANGUAGES = Object.freeze({
  da: 'Danish', de: 'German', es: 'Spanish', fi: 'Finnish', fr: 'French',
  it: 'Italian', nb: 'Norwegian', nl: 'Dutch', pt: 'Portuguese', sv: 'Swedish',
});

// The characters of the embedded document font (Didact Gothic, Latin), proven against the
// font file itself by test/adi-int02-document-translation.test.mjs.
export const FONT_RANGES = Object.freeze([
  [0x20, 0x7e], [0xa0, 0xff], [0x131, 0x131], [0x152, 0x153], [0x2bb, 0x2bc], [0x2c6, 0x2c6],
  [0x2da, 0x2da], [0x2dc, 0x2dc], [0x2013, 0x2014], [0x2018, 0x201a], [0x201c, 0x201e],
  [0x2022, 0x2022], [0x2026, 0x2026], [0x2039, 0x203a], [0x2044, 0x2044], [0x20ac, 0x20ac],
  [0x2122, 0x2122], [0x2212, 0x2212], [0x2215, 0x2215],
]);

export const baseLanguage = (tag) => new Intl.Locale(tag).language;

/** The canonical tag of a language documents can be issued in, or an error. */
export function translationLocale(value) {
  const tag = locale(value);
  if (tag === MASTER) throw Error('Original is immutable');
  const { language, script } = new Intl.Locale(tag);
  if (!TRANSLATION_LANGUAGES[language] || (script && script !== 'Latn')) throw Error('Unsupported document language');
  return tag;
}

/** Characters the document font cannot draw, ignoring any the English original already uses. */
export function unsupportedCharacters(text, english = '') {
  const original = new Set(english);
  return [...new Set(text)].filter((char) => {
    const code = char.codePointAt(0);
    return !original.has(char) && !FONT_RANGES.some(([from, to]) => code >= from && code <= to);
  });
}

/** Typographic spaces and hyphens with an exact equivalent in the document font. */
export function normaliseTypography(text) {
  return String(text).normalize('NFC').replace(/[\u2007\u2009\u202f]/g, '\u00a0').replace(/[\u2010\u2011]/g, '-')
    .replace(/[\u200b\ufeff\u00ad]/g, '').replace(/[ \t\r\n]+/g, ' ').trim();
}
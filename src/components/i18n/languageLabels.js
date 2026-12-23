// ADI-INT-01.1. Customer-facing language names for the Language & Region page.
//
// The master writing language is presented simply as English. British English
// and en-GB remain the internal master writing language and canonical locale:
// this module only decides how a language is named on screen.
//
// A regional variant names its region only where another variant of the same
// language is on offer, so ordinary choices stay uncluttered while English
// (United States), French (Canada) and Portuguese (Brazil) remain clearly
// distinguished. An internal locale code is never shown beside a selection.
export const MASTER_LOCALE = 'en-GB';

const languages = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' });
const regions = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });

// Language plus script: the part of a locale that names the language itself.
const variant = (tag) => {
  const locale = new Intl.Locale(tag);
  return locale.script ? `${locale.language}-${locale.script}` : locale.language;
};

const languageName = (tag) => {
  const locale = new Intl.Locale(tag);
  return languages.of(variant(tag)) || languages.of(locale.language) || tag;
};

export function languageLabel(tag, codes = []) {
  try {
    if (tag === MASTER_LOCALE) return languageName(tag);
    const locale = new Intl.Locale(tag);
    const region = locale.region ? regions.of(locale.region) : null;
    if (!region) return languageName(tag);
    const shared = codes.some((other) => {
      try { return other !== tag && variant(other) === variant(tag); } catch { return false; }
    });
    return shared ? `${languageName(tag)} (${region})` : languageName(tag);
  } catch {
    return tag;
  }
}
// ADI-INT-02. Quantities written as words ("four subwoofers") are engineering facts too.
// Each list holds accepted beginnings for two to twelve, so ordinary endings still match.
const ENGLISH = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const WORDS = {
  da: ['to|begge', 'tre', 'fire', 'fem', 'seks', 'syv', 'otte', 'ni', 'ti', 'elleve', 'tolv'],
  de: ['zwei|beid', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf'],
  es: ['dos|amb', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce'],
  fi: ['kaks|kahd|kaht|kahte|molem', 'kolm', 'nelj', 'viis|viid|viit', 'kuus|kuud|kuut', 'seits', 'kahdeks', 'yhdeks', 'kymmen', 'yksitoista', 'kaksitoista'],
  fr: ['deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze'],
  it: ['due|entramb', 'tre', 'quattro', 'cinque', 'sei', 'sette', 'otto', 'nove', 'dieci', 'undici', 'dodici'],
  nb: ['to|begge', 'tre', 'fire', 'fem', 'seks', 'sju|syv', 'åtte', 'ni', 'ti', 'elleve', 'tolv'],
  nl: ['twee|beide', 'drie', 'vier', 'vijf', 'zes', 'zeven', 'acht', 'negen', 'tien', 'elf', 'twaalf'],
  pt: ['dois|duas|amb', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze'],
  sv: ['två|båda', 'tre', 'fyra', 'fem', 'sex', 'sju', 'åtta', 'nio', 'tio', 'elva', 'tolv'],
};

/** English quantity words whose equivalent does not appear in the translation. */
export function missingQuantities(english, text, language) {
  return ENGLISH.filter((word, index) => {
    if (!new RegExp(`\\b${word}\\b`, 'i').test(english)) return false;
    return !new RegExp(`(?<![\\p{L}])(?:${WORDS[language][index]})`, 'iu').test(text);
  });
}
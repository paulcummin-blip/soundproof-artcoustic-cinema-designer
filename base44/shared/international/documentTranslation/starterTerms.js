// ADI-INT-02. Suggested specialist cinema terms, offered to a master administrator as a
// starting point. They are NOT approved terminology and no translation ever reads them:
// only a list an administrator has saved is used.
const ENGLISH = ['subwoofer', 'loudspeaker', 'surround speaker', 'overhead speaker', 'front wide', 'screen wall', 'reference seating position',
  'seating position', 'sound pressure level', 'frequency response', 'dynamic range', 'background noise', 'acoustic treatment', 'amplifier'];
const SUGGESTED = {
  da: ['subwoofer', 'højttaler', 'surroundhøjttaler', 'lofthøjttaler', 'front wide', 'lærredsvæg', 'referencesiddeplads', 'siddeplads', 'lydtryksniveau', 'frekvensgang', 'dynamikområde', 'baggrundsstøj', 'akustikbehandling', 'forstærker'],
  de: ['Subwoofer', 'Lautsprecher', 'Surround-Lautsprecher', 'Deckenlautsprecher', 'Front-Wide', 'Leinwandwand', 'Referenzsitzposition', 'Sitzposition', 'Schalldruckpegel', 'Frequenzgang', 'Dynamikumfang', 'Grundrauschen', 'Akustikbehandlung', 'Verstärker'],
  es: ['subwoofer', 'altavoz', 'altavoz envolvente', 'altavoz de techo', 'front wide', 'pared de pantalla', 'asiento de referencia', 'asiento', 'nivel de presión sonora', 'respuesta en frecuencia', 'rango dinámico', 'ruido de fondo', 'tratamiento acústico', 'amplificador'],
  fi: ['subwoofer', 'kaiutin', 'surround-kaiutin', 'kattokaiutin', 'front wide', 'valkokangasseinä', 'referenssipaikka', 'istumapaikka', 'äänenpainetaso', 'taajuusvaste', 'dynamiikka', 'taustamelu', 'akustointi', 'vahvistin'],
  fr: ['caisson de basses', 'enceinte', 'enceinte surround', 'enceinte de plafond', 'front wide', 'mur d’écran', 'position d’écoute de référence', 'place assise', 'niveau de pression acoustique', 'réponse en fréquence', 'plage dynamique', 'bruit de fond', 'traitement acoustique', 'amplificateur'],
  it: ['subwoofer', 'diffusore', 'diffusore surround', 'diffusore a soffitto', 'front wide', 'parete schermo', 'posizione di ascolto di riferimento', 'posto a sedere', 'livello di pressione sonora', 'risposta in frequenza', 'gamma dinamica', 'rumore di fondo', 'trattamento acustico', 'amplificatore'],
  nb: ['subwoofer', 'høyttaler', 'surroundhøyttaler', 'takhøyttaler', 'front wide', 'lerretsvegg', 'referansesitteplass', 'sitteplass', 'lydtrykknivå', 'frekvensrespons', 'dynamikkområde', 'bakgrunnsstøy', 'akustisk behandling', 'forsterker'],
  nl: ['subwoofer', 'luidspreker', 'surroundluidspreker', 'plafondluidspreker', 'front wide', 'schermwand', 'referentiezitpositie', 'zitpositie', 'geluidsdrukniveau', 'frequentierespons', 'dynamisch bereik', 'achtergrondgeluid', 'akoestische behandeling', 'versterker'],
  pt: ['subwoofer', 'coluna', 'coluna surround', 'coluna de teto', 'front wide', 'parede do ecrã', 'lugar de referência', 'lugar sentado', 'nível de pressão sonora', 'resposta em frequência', 'gama dinâmica', 'ruído de fundo', 'tratamento acústico', 'amplificador'],
  sv: ['subwoofer', 'högtalare', 'surroundhögtalare', 'takhögtalare', 'front wide', 'dukvägg', 'referensplats', 'sittplats', 'ljudtrycksnivå', 'frekvensgång', 'dynamiskt omfång', 'bakgrundsbrus', 'akustikbehandling', 'förstärkare'],
};

export const suggestedTerms = (language) => Object.fromEntries(ENGLISH.map((term, index) => [term, SUGGESTED[language][index]]));
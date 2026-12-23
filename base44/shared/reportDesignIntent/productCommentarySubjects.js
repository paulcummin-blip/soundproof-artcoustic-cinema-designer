/**
 * productCommentarySubjects.js (shared, TECHNICAL REPORT ONLY)
 * ------------------------------------------------------------
 * ADI-WRITER-03B. WHERE a product explanation may be printed, and what each place
 * assesses. One subject is one existing product-note location in the report; no
 * subject creates a page, a card or a heading.
 *
 * P14 has no subject here: the Subwoofer System section of the six-section narrative
 * already explains that page, and a second explanation would repeat it.
 *
 * `max` is the character limit of the space the printed page already gives this
 * wording. The browser mirrors keys, layers and limits in productCommentaryAuthority.js.
 * `facts` names the confirmed characteristics that bear on the subject, `reference` a
 * result at the reference seat alone, and `consistency` a result about how seats compare.
 *
 * Loudness words are listed in full. REPORT-10: an open-ended `loud` also matched
 * "loudspeaker", so ordinary sentences naming one were refused as off the subject.
 */
const GEOMETRY_ONLY = /\b(?:sensitiv\w*|output|power|loud(?:er|est|ly|ness)?|spl|dynamic\w*|amplif\w*|dispersion|coverage)\b/i;
const MATCHING_ONLY = /\b(?:sensitiv\w*|output capability|power handling|dispersion|loud(?:er|est|ly|ness)?)\b/i;
const COVERAGE_ONLY = /\b(?:sensitiv\w*|output|power handling|loud(?:er|est|ly|ness)?|spl)\b/i;
const BASS_ONLY = /\b(?:sensitiv\w*|coverage|dispersion|directivity|dialogue)\b/i;

export const PRODUCT_COMMENTARY_SUBJECTS = Object.freeze([
  { key: 'p2-system-architecture', parameters: [2], layers: ['lcr', 'surrounds', 'overheads'], max: 230, unrelated: GEOMETRY_ONLY,
    assesses: 'the loudspeaker layout: how many positions the design uses around and above the audience',
    explain: 'what the chosen arrangement of positions contributes. Never credit a layout result to sensitivity, output or coverage.' },
  { key: 'p5', parameters: [5], layers: ['surrounds'], max: 190, unrelated: GEOMETRY_ONLY,
    assesses: 'the horizontal angle between neighbouring surround loudspeakers',
    explain: 'how the number and position of the surrounds serve this seating. Never credit the angle to the model.' },
  { key: 'p9', parameters: [9], layers: ['overheads'], max: 190, unrelated: GEOMETRY_ONLY,
    assesses: 'the vertical angle between neighbouring overhead loudspeakers',
    explain: 'how the overhead positions serve this seating and ceiling. Never credit the angle to the model.' },
  { key: 'best-listening-area', parameters: [4, 6, 10], layers: ['lcr', 'surrounds', 'overheads'], max: 150, unrelated: MATCHING_ONLY, consistency: true,
    assesses: 'level matching between loudspeakers, seat by seat',
    explain: 'how using matching models or the arrangement of positions relates to level balance.' },
  { key: 'front-soundstage-dynamic-range', parameters: [12], layers: ['lcr'], max: 230, reference: true, facts: ['sensitivity1W', 'continuous1m'],
    assesses: 'the output of the screen loudspeakers at the reference seat',
    explain: 'why this model suits the listening distance and required output in this room: sensitivity, array design or output capability where the product knowledge confirms them.' },
  { key: 'non-screen-dynamic-range', parameters: [13], layers: ['surrounds', 'overheads'], max: 230, reference: true, facts: ['sensitivity1W', 'continuous1m'],
    assesses: 'the output of the surround and overhead loudspeakers at the reference seat',
    explain: 'why these models suit their distance, role and required output in this room.' },
  { key: 'timbre-consistency', parameters: [17], layers: ['surrounds', 'overheads'], max: 230, unrelated: COVERAGE_ONLY, consistency: true, facts: ['coverageHV'],
    assesses: 'how much the tone of the surround and overhead loudspeakers varies between seats',
    explain: 'how confirmed coverage, aiming or installed position relates to the seating.' },
  { key: 'screen-coverage', parameters: [16], layers: ['lcr'], max: 220, unrelated: COVERAGE_ONLY, consistency: true, facts: ['coverageHV'],
    assesses: 'how much the tone of the screen loudspeakers varies between seats',
    explain: 'how confirmed coverage or aiming relates to the seating: how the tone holds as listeners sit away from the centre. Output and loudness are not assessed here.' },
  { key: 'bass-extension', parameters: [18], layers: ['subwoofers'], max: 220, unrelated: BASS_ONLY, facts: ['rangeHz', 'usableLFminus6Hz'],
    assesses: 'how low the subwoofer system extends in this room',
    explain: 'why this subwoofer model, quantity or deployment suits the extension this room is designed for. Never imply full output at the lowest frequency, and never credit extension to the enclosure type alone.' },
  { key: 'p19-rsp', parameters: [19], layers: ['subwoofers'], max: 190, unrelated: BASS_ONLY, reference: true,
    assesses: 'the predicted bass response at the reference seat after calibration',
    explain: 'how the recorded subwoofer deployment supports the response at the reference seat.' },
  { key: 'bass-consistency', parameters: [20], layers: ['subwoofers'], max: 220, unrelated: BASS_ONLY, consistency: true,
    assesses: 'how consistent the bass is between seats',
    explain: 'how the recorded subwoofer deployment relates to bass across the seating. Quantity alone never proves consistency. Where the result varies between seats, say what the placement is there to do and that the bass still varies.' },
].map((entry) => Object.freeze(entry)));

export const productCommentarySubject = (key) => PRODUCT_COMMENTARY_SUBJECTS.find((entry) => entry.key === key) || null;

/** One printed schedule entry in a form both sides of the app read identically. */
function entrySignature(text) {
  const value = String(text || '').toUpperCase().replace(/\s+/g, ' ').trim();
  if (!value || value === 'NONE SPECIFIED') return null;
  const side = value.match(/\((FRONT|REAR)\)/)?.[1] || '';
  const bare = value.replace(/\([^)]*\)/g, '').replace(/CENTRE CABINETS/g, '').trim();
  const [, name, count] = bare.match(/^(.*?)(?:\s*[×X]\s*(\d+))?$/);
  return `${name.trim()}*${Number(count) || 1}${side ? `@${side}` : ''}`;
}

/** The models, quantities, roles and sides one subject's explanation was written about. */
export function productSignature(products, layers) {
  return layers.map((layer) => {
    const values = [products?.[layer]].flat().filter(Boolean).flatMap((value) => String(value).split(/,\s*/));
    return `${layer}=${values.map(entrySignature).filter(Boolean).sort().join('+')}`;
  }).join(';');
}

/** A published level as a number, 0 for below Level 1, or null when none is stated. */
export function publishedLevelNumber(level) {
  const text = String(level ?? '').trim().toUpperCase();
  if (/^L[1-4]$/.test(text)) return Number(text[1]);
  return /^(?:FAIL|F|L0|0|BELOW L(?:EVEL )?1)$/.test(text) ? 0 : null;
}

/** Whether every result of a seat-comparison subject is at the lowest level. */
export const variesBetweenSeats = (subject) => subject.consistency === true
  && subject.results.every((row) => publishedLevelNumber(row.seat_results?.all ?? row.level) <= 1);

export default PRODUCT_COMMENTARY_SUBJECTS;
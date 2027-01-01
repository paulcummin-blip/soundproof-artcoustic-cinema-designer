/**
 * REPORT-09B.2. PROOF ONLY. Candidate treatments for artwork that is reproduced
 * very small. Candidate choices stay in the proof; the approved D and pixel algorithm are shared.
 *
 * Every candidate starts from the same original pixels, is worked at the source's
 * own resolution and changes ink only. Size, crop, placement and clipping are
 * never touched, and ink is added only inside the visible crop, which is the
 * cabinet's own footprint, so the cabinet never becomes larger.
 *
 *   lineMm    printed line weight aimed for. The growth needed is worked out from
 *             this artwork's own line weight at its own printed size, so a larger
 *             reproduction needs less and, past its aim, none. It is an aim for a
 *             raster drawing, not an exact vector stroke.
 *   gapShare  how much of any white gap its two lines may take between them. A gap
 *             always keeps the rest, so drivers and details cannot merge.
 *   contrast  darkness range stretched to full ink. Below `from` stays white.
 */
import { BALANCED_ARTWORK_TREATMENT } from '../../report/elevation/artworkTreatment.js';
export * from '../../report/elevation/artworkTreatment.js';

export const TREATMENTS = Object.freeze({
  A: { label: 'A · Original', note: 'Current approved artwork, untouched.' },
  B: { label: 'B · Contrast', note: 'Soft line edges darkened. No line is widened.', contrast: { from: 0.02, to: 0.4 } },
  C1: { label: 'C1 · Light', note: 'Fine lines aim for 0.10 mm, keeping at least 70% of every gap.', lineMm: 0.10, gapShare: 0.30 },
  C2: { label: 'C2 · Medium', note: 'Fine lines aim for 0.13 mm, keeping at least 55% of every gap.', lineMm: 0.13, gapShare: 0.45 },
  C3: { label: 'C3 · Strong', note: 'Fine lines aim for 0.18 mm, keeping only 30% of every gap.', lineMm: 0.18, gapShare: 0.70 },
  D: BALANCED_ARTWORK_TREATMENT,
});
export const TREATMENT_IDS = Object.keys(TREATMENTS);


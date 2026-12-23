/**
 * REPORT-09B.2. The artwork proof's disposable designs: one product at five room
 * widths, so only the size it is reproduced at changes. Nothing reads a project.
 */
import { proofRoom, proofSpeaker } from './proofDesigns';

export const ROOM_WIDTHS = Object.freeze({
  3.9: { length: 5.2, height: 2.4, screenInches: 100 },
  5: { length: 6.5, height: 2.5, screenInches: 120 },
  7: { length: 8.2, height: 2.8, screenInches: 150 },
  10.1: { length: 9.3, height: 2.78, screenInches: 160 },
  12: { length: 14, height: 3.2, screenInches: 200 },
});

export const PROOF_PRODUCTS = Object.freeze({
  'q4-3': 'Spitfire Q4-3',
  'q6-3': 'Spitfire Q6-3',
  'q4-5': 'Spitfire Q4-5',
  'q8-5': 'Spitfire Q8-5',
  'evolve-1-1': 'EVOLVE 1-1 (vector drawing)',
  'evolve-2-1': 'EVOLVE 2-1',
  'evolve-3-1': 'EVOLVE 3-1',
  'evolve-4-2': 'EVOLVE 4-2',
  'evolve-6-3': 'EVOLVE 6-3',
  'evolve-8-4': 'EVOLVE 8-4',
  'rotated-c1': 'C-1, rotated centres',
  soundbar: 'Multi soundbar',
});

const TV = { aspectRatio: '16:9', tvPresetKey: 'tv83', tvWidthMm: 1842, heightFromFloorM: 0.9, borderThicknessM: 0.01 };

export function artworkProofDesign(product, width) {
  const size = ROOM_WIDTHS[width];
  const label = `${PROOF_PRODUCTS[product]} · ${width} m`;
  // A subwoofer stands beside the artwork: it is drawn as vector lines, so it is
  // never treated and shows what an untreated line looks like on the same sheet.
  const common = { label, width: Number(width), ...size, front: [['sub3-12', 0.11]], rearSub: [['sub3-12', 0.89]] };
  if (product === 'rotated-c1') {
    const mid = width / 2;
    return proofRoom({
      ...common, screenInches: 72.5, screen: TV, lcr: [], surround: 'q4-3', rear: 'evolve-3-1',
      speakers: [
        proofSpeaker('FL', 'q4-3', mid - 1.35, 0.12, 1.3),
        proofSpeaker('FCL', 'c-1', mid - 1.05, 0.065, 1.3, { orientation: 'vertical' }),
        proofSpeaker('FCR', 'c-1', mid + 1.05, 0.065, 1.3, { orientation: 'vertical' }),
        proofSpeaker('FR', 'q4-3', mid + 1.35, 0.12, 1.3),
      ],
    });
  }
  if (product === 'soundbar') {
    return proofRoom({
      ...common, screenInches: 72.5, screen: TV, lcr: [], surround: 'q4-3', rear: 'evolve-3-1',
      speakers: [proofSpeaker('FC', 'multi-lcr', width / 2, 0.065, 0.75)],
    });
  }
  return proofRoom({ ...common, lcr: [product, product, product], surround: product, rear: product });
}
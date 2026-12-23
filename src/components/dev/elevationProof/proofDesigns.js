/**
 * REPORT-09B. Disposable designs for the elevation publication proof. Fixed
 * numbers only: nothing here reads or writes a project. The reference design
 * repeats the installed geometry of the 10.1 m room the defect was measured in.
 */
const speaker = (role, model, x, y, z, extra = {}) => ({ id: `proof-${role}`, role, model, position: { x, y, z }, rotation: { x: 0, y: 0, z: 0 }, ...extra });
const sub = (id, group, model, x, y, rotationDeg = 0) => ({ id, group, model, enabled: true, position: { x, y }, bottomHeightM: 0, rotationDeg, orientation: null });

function room({ label, width, length, height, screenInches, lcr, surround, rear, front, rearSub, screen = {}, speakers = null }) {
  const spread = Math.min(width * 0.36, 1.894);
  return {
    label,
    dimensions: { width, length, height },
    screen: { visibleWidthInches: screenInches, aspectRatio: '2.35:1', heightFromFloorM: 0.5, borderThicknessM: 0.08, ...screen },
    speakers: [
      ...(speakers || [
        speaker('FL', lcr[0], width / 2 - spread, 0.12, 1.2),
        speaker('FC', lcr[1], width / 2, 0.065, 1.2),
        speaker('FR', lcr[2], width / 2 + spread, 0.12, 1.2),
      ]),
      speaker('SL', surround, 0.051, length * 0.62, 1.3),
      speaker('SR', surround, width - 0.051, length * 0.62, 1.3),
      speaker('LW', rear, 0.051, length * 0.32, 1.3),
      speaker('RW', rear, width - 0.051, length * 0.32, 1.3),
      speaker('SBL', rear, width * 0.25, length - 0.051, 1.3),
      speaker('SBR', rear, width * 0.75, length - 0.051, 1.3),
    ],
    frontSubs: front.map(([model, share], i) => sub(`proof-front-${i}`, 'front', model, width * share, 0.2)),
    rearSubs: rearSub.map(([model, share], i) => sub(`proof-rear-${i}`, 'rear', model, width * share, length - 0.15, 180)),
    seat: { x: width / 2, y: length * 0.47, z: 1.2 },
  };
}

const reference = room({
  label: '10.1 m reference · Q4-3', width: 10.1, length: 9.3, height: 2.78, screenInches: 160,
  lcr: ['q4-3', 'q4-3', 'q4-3'], surround: 'evolve-3-1', rear: 'evolve-3-1', front: [], rearSub: [['sub3-12', 0.11], ['sub3-12', 0.89]],
  speakers: [
    speaker('FL', 'q4-3', 3.156, 0.12, 1.4265, { rotation: { x: 0, y: 24.12, z: 0 } }),
    speaker('FC', 'q4-3', 5.05, 0.065, 1.4265),
    speaker('FR', 'q4-3', 6.944, 0.12, 1.4265, { rotation: { x: 0, y: -24.12, z: 0 } }),
  ],
});

export { room as proofRoom, speaker as proofSpeaker };

export const PROOF_DESIGNS = Object.freeze({
  reference,
  'room-3.9': room({ label: '3.9 m · EVOLVE', width: 3.9, length: 5.2, height: 2.4, screenInches: 100, lcr: ['evolve-4-2', 'evolve-4-2', 'evolve-4-2'], surround: 'evolve-2-1', rear: 'evolve-1-1', front: [['sub2-12', 0.12]], rearSub: [] }),
  'room-5': room({ label: '5 m · mixed Q and EVOLVE', width: 5, length: 6.5, height: 2.5, screenInches: 120, lcr: ['q6-3', 'q4-5', 'q6-3'], surround: 'q4-3', rear: 'evolve-3-1', front: [['sub3-12', 0.1], ['sub3-12', 0.9]], rearSub: [['sub2-12', 0.5]] }),
  'room-7': room({ label: '7 m · Q8-5 with EVOLVE', width: 7, length: 8.2, height: 2.8, screenInches: 150, lcr: ['q8-5', 'q8-5', 'q8-5'], surround: 'evolve-6-3', rear: 'evolve-8-4', front: [['sub4-12', 0.15], ['sub4-12', 0.85]], rearSub: [['sub4-12', 0.5]] }),
  'room-12': room({ label: '12 m · Q4-3', width: 12, length: 14, height: 3.2, screenInches: 200, lcr: ['q4-3', 'q4-3', 'q4-3'], surround: 'q4-5', rear: 'evolve-4-2', front: [['sub4-12', 0.2], ['sub4-12', 0.8]], rearSub: [['sub3-12', 0.2], ['sub3-12', 0.8]] }),
  'rotated-centres': room({
    label: 'Rotated centre cabinets', width: 5, length: 6.5, height: 2.6, screenInches: 72.5,
    lcr: [], surround: 'evolve-3-1', rear: 'q8-5', front: [['sub2-12', 0.12]], rearSub: [],
    screen: { aspectRatio: '16:9', tvPresetKey: 'tv83', tvWidthMm: 1842, heightFromFloorM: 0.9, borderThicknessM: 0.01 },
    speakers: [
      speaker('FL', 'q4-3', 1.2, 0.12, 1.3),
      speaker('FCL', 'c-1', 1.45, 0.065, 1.3, { orientation: 'vertical' }),
      speaker('FCR', 'c-1', 3.55, 0.065, 1.3, { orientation: 'vertical' }),
      speaker('FR', 'q4-3', 3.8, 0.12, 1.3),
    ],
  }),
  soundbar: room({
    label: 'Integrated soundbar artwork', width: 4.5, length: 6, height: 2.5, screenInches: 72.5,
    lcr: [], surround: 'evolve-2-1', rear: 'q6-3', front: [], rearSub: [['sub2-12', 0.5]],
    screen: { aspectRatio: '16:9', tvPresetKey: 'tv83', tvWidthMm: 1842, heightFromFloorM: 0.9, borderThicknessM: 0.01 },
    speakers: [speaker('FC', 'multi-lcr', 2.25, 0.065, 0.75)],
  }),
});
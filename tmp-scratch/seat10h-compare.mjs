import fs from 'node:fs';
const load = p => import(`@/components/${p}`);
const { preliminaryPlacement } = await load('room/bass/seatingGuide/preliminaryPlacement');
const { listenerPosition } = await load('room/bass/seatingGuide/guideInputs');
const { resolveSeatPriority } = await load('utils/seatPriorityAuthority');
const E = await load('room/bass/stage1/stage1CandidateEvaluation');
const { runStage1SearchForQuantity } = await load('room/bass/stage1/stage1PlacementEngine');
const { stage1Installation } = await load('room/bass/stage1/stage1Installation');
const { DEFAULT_BEST_SUB_LAYOUT_PHYSICS: physicsOptions } = await load('room/bass/best-layout/bestSubLayoutPhysicsSnapshot');
const S2 = await load('room/bass/stage2/stage2CanonicalEvaluation');
const { installedBottomHeights } = await load('utils/subwooferMounting');

const data = JSON.parse(fs.readFileSync('tmp-scratch/seat10h-rooms.json'));
const DIMS = { A: [5, 6, 2.4], B: [5.5, 7.2, 2.7], C: [6.5, 8, 2.7] };
const room = process.argv[2];
const r = data[room];
const [widthM, lengthM, heightM] = DIMS[room];
const screenWidthM = r.screenIn * 0.0254;
const y = r.rspMode === 'manual_position' ? r.rspY : (screenWidthM / 2) / Math.tan(57.5 * Math.PI / 360) + 0.275;
const rspPosition = { x: widthM / 2, y, z: 1.2 };
const seats = r.seats.map(s => ({ id: s.id, ...listenerPosition(s), priority: resolveSeatPriority(s) }));
const roomDims = { widthM, lengthM, heightM };
const searchRoom = { ...roomDims, screenWidthM };
const fmt = list => list.map(s => `${s.x.toFixed(2)},${s.y.toFixed(2)},${s.z.toFixed(2)}`).join(' ');
console.log(room, { screenWidthM: +screenWidthM.toFixed(2), rspY: +y.toFixed(2), seats: seats.length });
for (const quantity of process.argv[3] ? [Number(process.argv[3])] : [1, 2, 4]) {
  const guide = await preliminaryPlacement({ roomDims, screenWidthM, rspPosition, seatingPositions: seats, physicsOptions, quantity });
  const ctx = E.prepareStage1Context({ roomDims: searchRoom, rspPosition, seatingPositions: r.seats, physicsOptions });
  const pool = { evaluate: async (c, o) => E.evaluateCandidate(c, ctx, o) };
  const result = await runStage1SearchForQuantity({ roomDims: searchRoom, rspPosition, seatingPositions: r.seats, physicsOptions, quantity, pool });
  const chosen = [result.recommendationFinalist, ...result.finalists].find(f => f?.id === result.recommendationId);
  const centres = chosen.sources.map(stage1Installation(searchRoom).centre);
  const same = guide && fmt(guide.sources) === fmt(centres);
  console.log(`q${quantity} same=${same} guide=${guide?.status} optimiser=${result.recommendationStatus} | ${fmt(centres)}`);
  const model = r.subs?.[0]?.model;
  if (quantity === 1 || !model) continue;
  const assess = heights => S2.evaluateStage2Finalist({ finalist: chosen, roomDims: searchRoom, rspPosition, seatingPositions: r.seats,
    selectedSubModel: model, amplifierPowerPerSubW: 500, p14TargetBasis: 'minimum', p14TargetLevel: 2, p14TargetDb: 112,
    p18TargetBasis: 'minimum', subwooferBottomHeightM: heights });
  for (const [label, heights] of [['installed', installedBottomHeights(r.subs, null, null)], ['old single height', 0.8], ['old floor', 0.05]]) {
    const a = assess(heights);
    if (!a || a.physicalRejection) { console.log('   rejected', label, JSON.stringify(a?.physicalRejection)?.slice(0,200)); continue; }
    const raw = S2.buildStage2Sources(chosen, searchRoom, model, 500, heights, rspPosition, true);
    const pick = Object.entries(a).filter(([k, v]) => /p1[489]|p20|usable/i.test(k) && ['number','string'].includes(typeof v)).map(([k, v]) => `${k}=${typeof v === 'number' ? +v.toFixed(2) : v}`);
    console.log(`   ${model} ${label}: z=${raw.map(x => x.z.toFixed(2)).join('/')} ${pick.join(' ')}`);
  }
}
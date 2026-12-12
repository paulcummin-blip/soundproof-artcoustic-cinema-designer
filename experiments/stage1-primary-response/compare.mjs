// Same-fingerprint, full-precision comparison of the Primary-seat responses for the
// recommended one-, two- and four-subwoofer arrangements of "test 12/12".
//
// Inputs are the saved design's own: room 4.5 x 6 x 2.4 m, one row of three seats
// (centre seat Primary and at the RSP, two Secondary), RSP (2.25, 2.648, 1.2). They
// reproduce the saved Stage 1 fingerprint stage1:v1:99482e238357fd85, which the script
// asserts before printing anything. The arrangements are the saved recommendations.
//
// Prints, per arrangement, P19 (RSP), P20 consistency (seat vs RSP) and the worst
// Primary seat's own response against the target (M-005).
//
// Run: node --import ./test/_alias-register.mjs experiments/stage1-primary-response/compare.mjs
import { prepareStage1Context, evaluateCandidate } from "@/components/room/bass/stage1/stage1CandidateEvaluation";
import { STAGE1_REFINEMENT_POINTS_PER_OCTAVE } from "@/components/room/bass/stage1/stage1Constants";
import { DEFAULT_BEST_SUB_LAYOUT_PHYSICS } from "@/components/room/bass/best-layout/bestSubLayoutPhysicsSnapshot";

const FINGERPRINT = "stage1:v1:99482e238357fd85";
const room = { widthM: 4.5, lengthM: 6, heightM: 2.4 };
const y = 2.6499616583000143;
const seat = (n, x, priority) => ({ id: `seat-r1-c${n}`, x, y, z: 1.2, rowNumber: 1, positionSource: "user", platformHeightM: 0, priority });
const seats = [seat(1, 1.65, "secondary"), seat(2, 2.25, "primary"), seat(3, 2.85, "secondary")];
const rsp = { x: 2.25, y: 2.648, z: 1.2 };

const ctx = prepareStage1Context({ roomDims: room, rspPosition: rsp, seatingPositions: seats, physicsOptions: DEFAULT_BEST_SUB_LAYOUT_PHYSICS });
if (ctx.fingerprint !== FINGERPRINT) throw new Error(`Fingerprint ${ctx.fingerprint} does not match ${FINGERPRINT}`);

const src = (xNorm, yNorm) => ({ xNorm, yNorm });
const arrangements = [
  { quantity: 1, id: "ONE_FRONT_MID:0.5_0", familyId: "ONE_FRONT_MID", sources: [src(0.5, 0)] },
  { quantity: 2, id: "TWO_SYMMETRIC_BOUNDARY_CUSTOM:0.4_0|0.6_1", familyId: "TWO_SYMMETRIC_BOUNDARY_CUSTOM", sources: [src(0.4, 0), src(0.6, 1)] },
  { quantity: 4, id: "RP22_C:0.33_0|0.67_0|0.33_1|0.67_1", familyId: "RP22_C", sources: [src(0.33, 0), src(0.67, 0), src(0.33, 1), src(0.67, 1)] },
];

const f2 = (v) => (Number.isFinite(v) ? v.toFixed(2) : "-");
console.log(`fingerprint ${ctx.fingerprint}  (matches the saved discovery)\n`);
console.log("subs | P19 RSP | P20 Primary vs RSP | Primary seat from target | Secondary vs RSP | Secondary from target");
for (const a of arrangements) {
  const result = evaluateCandidate(a, ctx, { pointsPerOctave: STAGE1_REFINEMENT_POINTS_PER_OCTAVE, returnResponseEvidence: true });
  const q = result.qualification;
  const rq = q.responseQuality;
  console.log(`${a.quantity}    | ±${f2(q.p19.deviationDb)}  | ${f2(q.p20.primary.worstDb)}               | ±${f2(rq?.primary?.worstDb)}                   | ${f2(q.p20.secondary.worstDb)}             | ±${f2(rq?.secondary?.worstDb)}`);
}
// Parity: the practical evidence extraction vs the previously demonstrated test 13/12 findings.
// Run: node --import ./test/_alias-register.mjs experiments/stage1-practical/parity1312.mjs
import fs from "node:fs";
import path from "node:path";
import { assessPracticalEvidence } from "@/components/room/bass/bda/stage1PracticalEvidence";

const dir = path.resolve("experiments/stage1-practical/results");
const load = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
const room0 = load("room-0.json");
export const frequencies = Object.values(room0.quantities)[0].finalist.qualification.curves.frequencies;
const rsp = load("test-13-12-rsp.json");
const full = { s: "secondary", p: "primary" };
const r = (v, d = 2) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);

export function curvesFor(q) {
  const d = load(`test-13-12-q${q}.json`);
  return { frequencies, rsp: rsp[q], seats: d.curves.map(([seatId, p, spl]) => ({ seatId, priority: full[p], spl })) };
}
export const ROOM_13_12 = { widthM: 4.5, lengthM: 6, heightM: 2.4 };
export const evidenceFor = (q) => assessPracticalEvidence({ curves: curvesFor(q), roomDims: ROOM_13_12 });

if (process.argv[1].endsWith("parity1312.mjs")) {
  console.log("fingerprint in fixtures:", load("test-13-12-q2.json").key.slice(0, 40), "|", rsp.fingerprint);
  const show = (d) => (d ? `${r(d.hz, 0)} Hz -${r(d.depthDb, 1)} dB (${r(d.startHz, 0)}-${r(d.endHz, 0)})` : "none");
  for (const q of [2, 4]) {
    const e = evidenceFor(q);
    console.log(`\n=== ${q}-sub === foundation ceiling ${r(e.foundationCeilingHz, 0)} Hz, occupied ${e.occupiedCount}, primary ${e.primaryCount}`);
    console.log(`  LF spread (20-80, 1/3 oct) all occupied: mean ${r(e.consistency.occupied.meanDb)} max ${r(e.consistency.occupied.maxDb)} @${r(e.consistency.occupied.maxHz, 0)} | primary: mean ${r(e.consistency.primary.meanDb)} max ${r(e.consistency.primary.maxDb)}`);
    console.log(`  shared (occupied avg): foundation ${show(e.foundationShared)} | upper bass ${show(e.upperBassShared)}`);
    console.log(`  RSP: foundation ${show(e.rsp?.foundation)} | upper bass ${show(e.rsp?.upperBass)}`);
    e.seats.forEach((s) => console.log(`  ${s.seatId} ${s.priority[0]}: foundation ${show(s.foundation)} | upper ${show(s.upperBass)}`));
    e.findings.forEach((f) => console.log(`  CANCELLATION ${f.region} ${f.scope} ${r(f.hz, 0)} Hz -${r(f.depthDb, 1)} dB span ${r(f.startHz, 0)}-${r(f.endHz, 0)} seats ${f.seatIds.map((s) => s.slice(5)).join(",")} [${f.priorities.join("/")}]`));
    console.log(`  shared peaks ${e.sharedPeaks.length}, narrow ${e.narrowCount}`);
  }
}
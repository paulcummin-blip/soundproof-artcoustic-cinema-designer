// Test 13/12 (4.5 x 6.0 x 2.4 m): what the practical judgement recognises in the saved two- and
// four-sub finalists (exact geometry fingerprint stage1:v1:7f7050c6a52b2bb0), and that no tier,
// verdict or qualification changes.
// Run: node --import ./test/_alias-register.mjs experiments/stage1-practical/test1312.mjs
import fs from "node:fs";
import path from "node:path";
import { evidenceFor } from "./parity1312.mjs";
import { comparePracticalEvidence, describePracticalDifferences } from "@/components/room/bass/bda/stage1PracticalJudgement";
import { MEANINGFUL_IMPROVEMENT_DB } from "@/components/room/bass/bda/stage1SimplerLayoutPreference";

const dir = path.resolve("experiments/stage1-practical/results");
const q = (n) => JSON.parse(fs.readFileSync(path.join(dir, `test-13-12-q${n}.json`), "utf8"));
const r = (v, d = 1) => (Number.isFinite(v) ? Number(v.toFixed(d)) : null);

const two = evidenceFor(2);
const four = evidenceFor(4);
const c = comparePracticalEvidence(two, four, MEANINGFUL_IMPROVEMENT_DB);
console.log("2-sub vs 4-sub (positive = the 4-sub is better), material difference", MEANINGFUL_IMPROVEMENT_DB, "dB");
const side = (n, s) => console.log(`  ${n}: ${s.state}${Number.isFinite(s.deltaDb) ? ` ${r(s.deltaDb)} dB` : ""}${s.hz ? ` near ${r(s.hz, 0)} Hz` : ""}`);
side("shared foundation", c.foundation);
side("shared upper bass", c.upperBass);
side("LF seat-to-seat consistency", c.consistency);
for (const g of ["primary", "secondary"]) for (const reg of ["foundation", "upperBass"]) side(`${g} seats ${reg}`, c.seats[g][reg]);

const d = describePracticalDifferences(two, four, MEANINGFUL_IMPROVEMENT_DB);
console.log("\n4-sub strengths over the 2-sub:");
d.strengths.forEach((s) => console.log(`  + ${s.label}: ${r(s.deltaDb)} dB${s.hz ? ` near ${r(s.hz, 0)} Hz` : ""}`));
console.log("4-sub concerns against the 2-sub:");
d.concerns.forEach((s) => console.log(`  - ${s.label}: ${r(s.deltaDb)} dB${s.hz ? ` near ${r(s.hz, 0)} Hz` : ""}`));

console.log("\nUnchanged by the judgement (read from the saved qualification):");
for (const n of [2, 4]) {
  const x = q(n);
  console.log(`  ${n}-sub ${x.status}, ${x.q.status}, P19 ±${x.q.p19.deviationDb} dB, Primary P20 ${x.q.p20.primary.worstDb} dB, Secondary P20 ${x.q.p20.secondary.worstDb} dB`);
}
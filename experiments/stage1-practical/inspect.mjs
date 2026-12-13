import fs from "node:fs";
import { ROOMS } from "/app/test/fixtures/primaryLedBenchmark.mjs";
import { assessPracticalEvidence } from "@/components/room/bass/bda/stage1PracticalEvidence";
const idx = Number(process.argv[2]);
const f = fs.readdirSync("/app/experiments/stage1-practical/results").filter(x=>/^room-\d+\.json$/.test(x));
for (const file of f) {
  const rec = JSON.parse(fs.readFileSync("/app/experiments/stage1-practical/results/"+file));
  if (rec.index !== idx) continue;
  console.log(rec.name);
  for (const [q, v] of Object.entries(rec.quantities)) {
    const e = assessPracticalEvidence({ curves: v.finalist.qualification.curves, roomDims: ROOMS[rec.index].roomDims });
    const s = (d) => d ? `${d.hz.toFixed(0)}Hz -${d.depthDb.toFixed(1)} [${d.startHz.toFixed(0)}-${d.endHz.toFixed(0)}]` : "none";
    console.log(`${q}-sub shared F ${s(e.foundationShared)} U ${s(e.upperBassShared)} ceiling ${e.foundationCeilingHz} cons ${e.consistency.occupied.meanDb.toFixed(1)}/${e.consistency.occupied.maxDb.toFixed(1)}`);
    e.seats.forEach(x => console.log(`   ${x.seatId} ${x.priority} F ${s(x.foundation)} U ${s(x.upperBass)}`));
    const sm = v.finalist.qualification.summary || v.qualificationSummary;
  }
}

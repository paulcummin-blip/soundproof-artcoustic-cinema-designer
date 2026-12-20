// report07-p18-result-box.test.mjs
// ---------------------------------
// REPORT-07 defect 6: the persistent P18 empty result box.
//
// Root cause: the report's not-stated marker ("—") was treated as a STATED
// value. P18 and P14 publish both a presentation text and the achieved value;
// when the bass presentation carried no formatted text the text was published as
// "—", and because a dash counted as stated it won over the real number, so the
// parameter's result box printed a dash on every report even though the achieved
// extension was published.
//
// The fix is in the shared stated-value rule, so every consumer falls through to
// the published value instead of a placeholder. Nothing about a grade, a level, a
// threshold or a calculation changes here: this is presentation resolution only,
// and a genuinely absent result still states "—".
//
// Run: node --import ./test/_mount-loader.mjs test/report07-p18-result-box.test.mjs

import {
  isStatedPrimitive,
  firstStatedPrimitive,
} from "../components/utils/renderSafe.jsx";
import { readReportParameter } from "../components/report/reportParameterEvidence.js";

let failures = 0;
function check(label, condition, detail) {
  if (condition) {
    console.log(`  PASS  ${label}`);
  } else {
    failures += 1;
    console.log(`  FAIL  ${label}${detail === undefined ? "" : `  → ${JSON.stringify(detail)}`}`);
  }
}

// A minimal published summary carrying only what this defect depends on.
const summaryWith = (roomResults) => ({
  roomResultsByParameter: roomResults,
  reportAuthority: { authority_fingerprint: "test", source_type: "preview" },
  project: { reportCounts: {} },
});

console.log("\n1. A dash placeholder is not a stated value");
for (const marker of ["—", "–", "-", "--"]) {
  check(`"${marker}" is unstated`, isStatedPrimitive(marker) === false);
}
check("an empty string is unstated", isStatedPrimitive("") === false);
check("NaN text is unstated", isStatedPrimitive("nan") === false);
check("null is unstated", isStatedPrimitive(null) === false);
check("numeric zero IS stated", isStatedPrimitive(0) === true);
check("text zero IS stated", isStatedPrimitive("0") === true);
check("a real value IS stated", isStatedPrimitive("30 Hz") === true);
check("a negative figure IS stated", isStatedPrimitive("-6 dB") === true);

console.log("\n2. P18 states the published extension, not the placeholder");
const p18Masked = readReportParameter(summaryWith({
  18: { level: "L2", value: 30, formatted: "—", targetBasis: "minimum", state: "scored" },
}), 18);
check("the result box states the achieved extension", p18Masked.value === "30", p18Masked.value);
check("the published grade is unchanged", p18Masked.level === "L2", p18Masked.level);
check("the published state is unchanged", p18Masked.state === "scored", p18Masked.state);
check("the published basis is unchanged", p18Masked.scope === "room", p18Masked.scope);
check("the card's own display expression states 30",
  firstStatedPrimitive([p18Masked.value], "—") === "30",
  firstStatedPrimitive([p18Masked.value], "—"));

console.log("\n3. A stated presentation text still wins");
const p18Formatted = readReportParameter(summaryWith({
  18: { level: "L2", value: 30, formatted: "30 Hz", targetBasis: "minimum", status: "scored" },
}), 18);
check("the formatted text is stated as published", p18Formatted.value === "30 Hz", p18Formatted.value);

console.log("\n4. A genuinely absent result still states nothing");
const p18Absent = readReportParameter(summaryWith({
  18: { level: "—", value: null, formatted: "—", status: "unavailable" },
}), 18);
check("an uncalculated P18 states the marker", p18Absent.value === "—", p18Absent.value);
check("an uncalculated P18 states no grade", p18Absent.level === "—", p18Absent.level);

console.log("\n5. A published zero is a result, not a placeholder");
const p18Zero = readReportParameter(summaryWith({
  18: { level: "L4", value: 0, formatted: "—", status: "scored" },
}), 18);
check("a zero value is stated", p18Zero.value === "0", p18Zero.value);

console.log("\n6. P14 is corrected by the same rule");
const p14Masked = readReportParameter(summaryWith({
  14: { level: "L3", value: 25, formatted: "—", status: "scored" },
}), 14);
check("P14 states the published value", p14Masked.value === "25", p14Masked.value);
check("P14's grade is unchanged", p14Masked.level === "L3", p14Masked.level);

console.log(`\n${failures === 0 ? "ALL P18 RESULT-BOX REGRESSIONS PASS" : `${failures} assertion(s) failed`}\n`);
process.exit(failures === 0 ? 0 : 1);
import test from "node:test";
import assert from "node:assert/strict";
import { runP18ExtensionAuthorityFixtures } from "../src/components/utils/p18ExtensionAuthorityFixtures.js";
import { runRp22GradingBoundaryFixtures } from "../src/components/utils/rp22/rp22GradingBoundaryFixtures.js";
import { runBassAuthoritativeAssessmentFixtures } from "../src/components/utils/bassAuthoritativeAssessmentFixtures.js";

test("P18 independent extension and operating-target boundaries", () => {
  assert.ok(runP18ExtensionAuthorityFixtures().passed > 0);
});
test("Other RP22 grading boundaries", () => {
  const result = runRp22GradingBoundaryFixtures();
  assert.equal(result.allPassed, true, JSON.stringify(result.results.filter((item) => !item.passed)));
});
test("Bass authoritative assessment fixtures", () => {
  const result = runBassAuthoritativeAssessmentFixtures();
  assert.equal(result.allPassed, true, JSON.stringify(result));
});

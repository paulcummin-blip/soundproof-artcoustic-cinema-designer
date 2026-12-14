import test from "node:test";
import assert from "node:assert/strict";
import { getPerSubwooferAmplifierAuthority, getUsableLfHz } from "@/components/utils/subwooferCapability";
test("capability resolves each model once per source, including mixed speakers and aliases", () => {
  let reads = 0;
  const subs = ["SUB2-12", "SUB3-12", "SUB4-12", "unknown"].map((key) => ({
    get modelKey() { reads++; return key; },
    subwooferAmplifierPowerW: 500,
  }));
  const a = getPerSubwooferAmplifierAuthority(subs);
  assert.equal(reads, subs.length);
  assert.deepEqual(a.sourceAuthorities.map(s => s.modelKey), ["sub2-12", "sub3-12", "sub4-12", "unknown"]);
  assert.equal(a.totalAvailablePowerW, 2000);
  reads = 0;
  getUsableLfHz(subs);
  assert.equal(reads, subs.length);
});


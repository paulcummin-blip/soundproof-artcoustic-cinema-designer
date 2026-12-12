import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// EP-09 / ADI-L009: ADI automatically optimises every valid electronic variable
// as one package. Source-level guards: they fail if a variable is dropped from the
// joint search, the 100 Hz start is lost, LFE extension is credited to crossover,
// or the principle and its limits leave the register.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

const search = read("src/components/room/bass/improveBassV2/crossoverIntegrationSearch.js");
const authority = read("src/components/room/bass/crossoverAuthority.js");
const register = JSON.parse(read("docs/adi/engineering-knowledge-register.json"));
const principles = read("docs/adi/ADI_ENGINEERING_PRINCIPLES.md");

test("the joint search varies frequency, both slopes, delay, gain, phase and polarity", () => {
  assert.match(search, /frequencyHz:hz/);
  assert.match(search, /speakerHpSlopeDbPerOct:hp/);
  assert.match(search, /subwooferLpSlopeDbPerOct:lp/);
  for (const field of ["delayMs", "gainDb", "phaseControlDeg", "polarity"]) {
    assert.ok(search.includes(field), `joint search must vary ${field}`);
  }
  assert.match(search, /for \(const hp of \[12,24\]\) for \(const lp of \[12,24\]\)/);
});

test("100 Hz stays the initial crossover and the installed setting is the baseline", () => {
  assert.match(authority, /DEFAULT_CROSSOVER_HZ = 100/);
  assert.match(search, /baselineScreen = screen\(\{crossover:currentCrossover,tuning:currentTuning\}\)/);
});

test("loudspeaker minimum crossovers are applied to every candidate", () => {
  assert.match(search, /resolveSharedCrossoverLimits/);
  assert.match(search, /candidate\.crossover = normaliseCrossoverConfig\(candidate\.crossover, limits\)/);
});

test("candidates are judged on the combined response and confirmed canonically", () => {
  assert.match(search, /combineTunedResponse\(rawTransfer/);
  assert.match(search, /evaluateStage2ConfirmationWithTuning/);
  assert.match(search, /responseBasis:"combined-lcr-sub"/);
});

test("a gain without credible benefit is rejected and Primary seats are protected", () => {
  assert.match(search, /No useful P19 or P20 improvement/);
  assert.match(search, /Insufficient P14 headroom/);
  assert.match(search, /before\.isPrimary \? 0\.5 : 2/);
  assert.match(search, /Physical correction constraints failed/);
});

test("crossover filtering is not credited to LFE extension or output capability", () => {
  // The search accepts only P19 and P20 evidence (plus subwoofer P14 headroom).
  assert.ok(!/achievedP18|p18Extension|achievedP12|achievedP13/.test(search));
  assert.ok(search.includes("achievedP19VariationDb") && search.includes("achievedP20VariationDb"));
});

test("the principle and its modelling limits are in the register and the principles document", () => {
  const byId = Object.fromEntries(register.lessons.map((l) => [l.id, l]));
  assert.equal(byId["ADI-L009"]?.status, "principle");
  assert.equal(byId["ADI-L010"]?.status, "confirmed_finding");
  assert.ok(byId["ADI-L010"].outstanding);
  assert.ok(principles.includes("EP-09"));
  assert.ok(principles.includes("ADI-L009") && principles.includes("ADI-L010"));
});
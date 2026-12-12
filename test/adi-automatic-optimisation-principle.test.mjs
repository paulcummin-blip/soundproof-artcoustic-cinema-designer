import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// EP-09 / ADI-L009 and EP-10 / ADI-L011: ADI uses every realistic electronic
// adjustment as one package, predictions are practical not exact, and the
// crossover region is described as modelled. Source-level guards.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

const search = read("src/components/room/bass/improveBassV2/crossoverIntegrationSearch.js");
const authority = read("src/components/room/bass/crossoverAuthority.js");
const regionCopy = read("src/components/room/bass/optimiserPlan/crossoverRegionPhaseAuthority.js");
const leverOrder = read("src/components/room/bass/optimiserPlan/optimiserLeverOrder.js");
const evidenceCopy = read("src/components/room/bass/optimiserPlan/optimiserCalibrationEvidence.js");
const canonical = read("src/components/room/bass/stage2/stage2CanonicalEvaluation.js");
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

test("candidates use the combined response and finalists run the canonical chain including EQ", () => {
  assert.match(search, /combineTunedResponse\(rawTransfer/);
  assert.match(search, /evaluateStage2ConfirmationWithTuning/);
  assert.match(search, /responseBasis:"combined-lcr-sub"/);
  assert.match(canonical, /eqFilterBank/);
  assert.match(canonical, /EQ candidate pool|EQ pool/);
});

test("a gain without credible benefit is rejected and Primary seats and headroom are protected", () => {
  assert.match(search, /No useful P19 or P20 improvement/);
  assert.match(search, /Insufficient P14 headroom/);
  assert.match(search, /before\.isPrimary \? 0\.5 : 2/);
  assert.match(search, /Physical correction constraints failed/);
});

test("crossover filtering is not credited to LFE extension or output capability", () => {
  assert.ok(!/achievedP18|p18Extension|achievedP12|achievedP13/.test(search));
  assert.ok(search.includes("achievedP19VariationDb") && search.includes("achievedP20VariationDb"));
});

test("no outdated claim that the crossover region is not modelled remains in the copy", () => {
  for (const [name, text] of Object.entries({ regionCopy, leverOrder, evidenceCopy })) {
    assert.doesNotMatch(text, /does not model (crossover-region )?phase/i, name);
    assert.doesNotMatch(text, /no main-speaker high-pass path/i, name);
    assert.doesNotMatch(text, /crossover region is not evaluated/i, name);
    assert.doesNotMatch(text, /crossover-region phase is not modelled/i, name);
  }
  assert.match(regionCopy, /Included in crossover integration/);
});

test("the principles and the practical modelling limits are in the register and the principles document", () => {
  const byId = Object.fromEntries(register.lessons.map((l) => [l.id, l]));
  assert.equal(byId["ADI-L009"]?.status, "principle");
  assert.equal(byId["ADI-L010"]?.status, "confirmed_finding");
  assert.ok(byId["ADI-L010"].outstanding);
  assert.equal(byId["ADI-L011"]?.status, "principle");
  assert.equal(byId["ADI-L013"]?.status, "accepted_correction");
  assert.equal(byId["ADI-L014"]?.status, "accepted_correction");
  assert.ok(principles.includes("worse of the two"), "EP-11 states the Primary-seat rule");
  for (const id of ["EP-09", "EP-10", "EP-11", "ADI-L009", "ADI-L010", "ADI-L011", "ADI-L013"]) {
    assert.ok(principles.includes(id), `${id} missing from principles`);
  }
});
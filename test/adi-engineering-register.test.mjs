import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const exists = (rel) => fs.existsSync(path.join(root, rel));

const register = JSON.parse(read("docs/adi/engineering-knowledge-register.json"));
const principles = read("docs/adi/ADI_ENGINEERING_PRINCIPLES.md");
const history = read("docs/adi/methodology-history.md");
const lessons = register.lessons;
const STATUSES = Object.keys(register.statuses);
const historyIds = new Set([...history.matchAll(/^## (M-\d+)/gm)].map((m) => m[1]));

test("lessons have unique ids, valid statuses and required fields", () => {
  const ids = lessons.map((l) => l.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const l of lessons) {
    assert.match(l.id, /^ADI-L\d{3}$/);
    assert.ok(STATUSES.includes(l.status), `${l.id} status ${l.status}`);
    for (const f of ["title", "lesson", "category"]) assert.ok(l[f], `${l.id} missing ${f}`);
    for (const f of ["evidence", "engineering_review_refs", "methodology", "regression"]) {
      assert.ok(Array.isArray(l[f]), `${l.id}.${f} must be an array`);
    }
    assert.ok(l.evidence.length > 0, `${l.id} needs supporting evidence`);
  }
});

test("an accepted correction has methodology history and existing regression tests", () => {
  for (const l of lessons.filter((x) => x.status === "accepted_correction")) {
    assert.ok(l.methodology.length > 0, `${l.id} has no methodology entry`);
    assert.ok(l.regression.length > 0, `${l.id} has no regression test`);
    assert.equal(l.outstanding, null, `${l.id} is accepted but still lists outstanding work`);
    for (const m of l.methodology) assert.ok(historyIds.has(m), `${l.id} cites missing ${m}`);
  }
});

test("unfinished work is never classified as resolved", () => {
  for (const l of lessons.filter((x) => x.status === "confirmed_finding" || x.status === "outstanding_investigation")) {
    assert.ok(l.outstanding, `${l.id} must state what is outstanding`);
    assert.equal(l.methodology.length, 0, `${l.id} cannot have accepted methodology yet`);
  }
});

test("every referenced file exists", () => {
  for (const l of lessons) {
    for (const rel of l.regression) assert.ok(exists(rel), `${l.id} regression ${rel} missing`);
    for (const e of l.evidence) {
      if (e.type !== "engineering_review") assert.ok(exists(e.ref), `${l.id} evidence ${e.ref} missing`);
    }
  }
});

test("Engineering Review is referenced by set_key only, never duplicated", () => {
  for (const l of lessons) {
    for (const ref of l.engineering_review_refs) {
      assert.deepEqual(Object.keys(ref), ["set_key"], `${l.id} review ref must hold only set_key`);
      assert.match(ref.set_key, /^[0-9a-f]{64}$/);
    }
  }
});

test("every lesson appears in the principles document, and the seven initial lessons are present", () => {
  for (const l of lessons) assert.ok(principles.includes(l.id), `${l.id} missing from principles`);
  assert.ok(lessons.length >= 7);
});

test("methodology history entries are all cited by the register", () => {
  const cited = new Set(lessons.flatMap((l) => l.methodology));
  for (const id of historyIds) assert.ok(cited.has(id), `${id} is not linked to any lesson`);
});

test("the current Stage 1 algorithm version is recorded in the methodology history", () => {
  const constants = read("base44/shared/bassPlacement/stage1/stage1Constants.js");
  const version = constants.match(/STAGE1_PLACEMENT_ALGORITHM_VERSION\s*=\s*"([^"]+)"/)?.[1];
  assert.ok(version);
  assert.ok(history.includes(version), `record algorithm ${version} in docs/adi/methodology-history.md`);
});
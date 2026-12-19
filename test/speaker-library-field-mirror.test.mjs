import test from "node:test";
import assert from "node:assert/strict";
import { SPEC_FIELDS as server } from "../base44/shared/speakerLibrary/specificationRules.js";
import { SPEC_FIELDS as browser } from "../src/components/speakerLibrary/model/specificationFields.js";

test("the browser's editable-field table matches the server's", () => {
  assert.deepEqual(browser, server);
});
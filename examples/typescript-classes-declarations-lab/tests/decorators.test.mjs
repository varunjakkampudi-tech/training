import assert from "node:assert/strict";
import test from "node:test";
import { StandardJob } from "../dist/standard/src/decorators/standard-example.js";
import { standardTrace } from "../dist/standard/src/decorators/standard-implementation.js";
import { LegacyJob } from "../dist/legacy/src/decorators/legacy-example.js";
import { legacyTrace } from "../dist/legacy/src/decorators/legacy-implementation.js";

test("standard decorators wrap the method using a value and context", () => {
  assert.equal(new StandardJob().run("email"), "standard:email");
  assert.deepEqual(standardTrace, ["run"]);
});

test("legacy decorators wrap the method using target, key, and descriptor", () => {
  assert.equal(new LegacyJob().run("email"), "legacy:email");
  assert.deepEqual(legacyTrace, ["run"]);
});

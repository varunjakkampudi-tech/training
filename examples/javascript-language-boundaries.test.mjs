import test from "node:test";
import assert from "node:assert/strict";
import { sparseMap, teachingBind } from "./javascript-language-boundaries.mjs";

test("sparseMap skips holes and preserves sparse shape like native map", () => {
  const source = [, 7, , 11];
  const calls = [];
  const actual = sparseMap(source, (value, index, array) => {
    calls.push(index);
    assert.equal(array, source);
    return value * 2;
  });
  assert.deepEqual(calls, [1, 3]);
  assert.equal(actual.length, 4);
  assert.equal(0 in actual, false);
  assert.equal(1 in actual, true);
  assert.equal(2 in actual, false);
  assert.deepEqual(actual, source.map((value) => value * 2));
});

test("teachingBind supports ordinary calls and partial arguments", () => {
  function add(a, b) { return this.base + a + b; }
  assert.equal(teachingBind(add, { base: 10 }, 2)(3), 15);
});

test("teachingBind remains constructible when its target is constructible", () => {
  function Pair(left, right) { this.values = [left, right]; }
  const BoundPair = teachingBind(Pair, { ignored: true }, "left");
  const pair = new BoundPair("right");
  assert.deepEqual(pair.values, ["left", "right"]);
  assert.equal(pair instanceof Pair, true);
  assert.equal(pair instanceof BoundPair, true);
});

test("teachingBind delegates non-constructible target failure to Reflect.construct", () => {
  const BoundArrow = teachingBind(() => 1, null);
  assert.throws(() => new BoundArrow(), TypeError);
});

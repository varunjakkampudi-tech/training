import assert from "node:assert/strict";
import test from "node:test";
import { lowerBound } from "./lower-bound.mjs";

const scenarios = [
  ["empty", [], 1, 0],
  ["one equal value", [3], 3, 0],
  ["before first", [3, 7, 8], 1, 0],
  ["after last", [3, 7, 8], 9, 3],
  ["between values", [3, 7, 8], 5, 1],
  ["at last", [3, 7, 8], 8, 2],
  ["first of duplicates", [1, 3, 3, 3, 7], 3, 1],
  ["negative values", [-9, -5, 0], -7, 1],
];
for (const [name, values, target, expected] of scenarios) {
  test(name, () => assert.equal(lowerBound(values, target), expected));
}

test("agrees with a linear reference across every small sorted fixture", () => {
  let fixtures = 0;
  function verify(prefix, next, remaining) {
    for (let target = -3; target <= 3; target++) {
      const expected = prefix.findIndex(value => value >= target);
      const actual = lowerBound(prefix, target);
      assert.equal(actual, expected === -1 ? prefix.length : expected);
      assert.ok(prefix.slice(0, actual).every(value => value < target));
      assert.ok(prefix.slice(actual).every(value => value >= target));
      fixtures++;
    }
    if (!remaining) return;
    for (let n = next; n <= 2; n++) verify([...prefix, n], n, remaining - 1);
  }
  verify([], -2, 5);
  assert.equal(fixtures, 1764);
});

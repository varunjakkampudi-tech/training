import assert from "node:assert/strict";
import test from "node:test";
import {
  offset,
  readOnlyArrayAlias,
  readOnlyTupleAlias,
  ticketCount
} from "../dist/collection-models.js";

test("arrays allow variable length while tuples keep fixed positions", () => {
  assert.equal(ticketCount([]), 0);
  assert.deepEqual(offset([3, 4], [-1, 2]), [2, 6]);
});

test("readonly array and tuple types do not freeze shared runtime values", () => {
  assert.deepEqual(readOnlyArrayAlias(), ["access", "billing"]);
  assert.deepEqual(readOnlyTupleAlias(), [6, 4]);
});

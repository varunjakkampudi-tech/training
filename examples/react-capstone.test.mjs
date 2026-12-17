import assert from "node:assert/strict";
import test from "node:test";
import { counts, initialState, reducer, visibleItems } from "./react-capstone/state.mjs";

const seed = () =>
  [
    { type: "added", item: { id: 1, title: "Learn hooks", done: false } },
    { type: "added", item: { id: 2, title: "Ship app", done: true } },
  ].reduce(reducer, initialState);

test("reducer adds, toggles immutably, filters, counts", () => {
  const state = seed();
  const toggled = reducer(state, { type: "toggled", id: 1 });
  assert.equal(state.items[0].done, false);
  assert.equal(toggled.items[0].done, true);
  assert.deepEqual(counts(toggled), { total: 2, open: 0, done: 2 });
  const filtered = reducer(toggled, { type: "filter", filter: "open" });
  assert.equal(visibleItems(filtered).length, 0);
});

test("optimistic toggle rolls back on failure", () => {
  const optimistic = reducer(seed(), { type: "optimistic-toggle", id: 1 });
  assert.equal(optimistic.items[0].done, true);
  assert.equal(optimistic.items[0].pending, true);
  const rolled = reducer(optimistic, { type: "rollback", id: 1, error: "offline" });
  assert.equal(rolled.items[0].done, false);
  assert.equal(rolled.items[0].pending, false);
  assert.equal(rolled.error, "offline");
});

test("unknown actions fail loudly", () => {
  assert.throws(() => reducer(initialState, { type: "nope" }), /unknown action/);
});

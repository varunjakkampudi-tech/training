import test from "node:test";
import assert from "node:assert/strict";

test("native Promise.all fulfills an empty iterable", async () => {
  assert.deepEqual(await Promise.all([]), []);
});

test("native Promise.all consumes sparse arrays as iterable values", async () => {
  const sparse = [, 7];
  assert.deepEqual(await Promise.all(sparse), [undefined, 7]);
});

test("native Promise.all accepts Sets", async () => {
  assert.deepEqual(await Promise.all(new Set([1, Promise.resolve(2)])), [1, 2]);
});

test("native Promise.all preserves input order, not settlement order", async () => {
  const delayed = (value, ms) => new Promise((resolve) => setTimeout(() => resolve(value), ms));
  assert.deepEqual(await Promise.all([delayed("first", 20), delayed("second", 1)]), ["first", "second"]);
});

test("native Promise.all rejects when an input rejects", async () => {
  const reason = new Error("fixture rejection");
  await assert.rejects(Promise.all([Promise.resolve(1), Promise.reject(reason)]), (error) => error === reason);
});

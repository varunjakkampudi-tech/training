import assert from "node:assert/strict";
import test from "node:test";
import { decideRoute, invalidationsFor, tagFor } from "./nextjs-capstone/cache-policy.mjs";

test("personalized or fresh routes are dynamic no-store", () => {
  assert.equal(decideRoute({ personalized: true }).mode, "dynamic");
  assert.equal(decideRoute({ needsFresh: true }).cache, "no-store");
});

test("static vs ISR by change frequency", () => {
  assert.equal(decideRoute({ changesPerDay: 0 }).mode, "static");
  const isr = decideRoute({ changesPerDay: 24, hasParams: true });
  assert.equal(isr.mode, "isr-params");
  assert.equal(isr.revalidate, 3600);
});

test("tag invalidation plans are explicit", () => {
  assert.equal(tagFor("product", 42), "product:42");
  assert.deepEqual(invalidationsFor({ type: "product-updated", id: 42 }), [
    "product:42",
    "product:list",
    "/products",
  ]);
  assert.throws(() => invalidationsFor({ type: "nope" }), /unknown event/);
});

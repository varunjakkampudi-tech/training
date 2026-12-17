import assert from "node:assert/strict";
import test from "node:test";
import { conditionalUpdate, createIdempotencyStore, problem } from "./restapi-capstone/idempotency.mjs";

test("idempotent POST replays instead of double-charging", () => {
  const store = createIdempotencyStore();
  let charges = 0;
  const fn = () => ({ status: 201, body: { charge: ++charges } });
  const first = store.execute("key-1", "hash-a", fn);
  const retry = store.execute("key-1", "hash-a", fn);
  assert.equal(first.body.charge, 1);
  assert.equal(retry.replayed, true);
  assert.equal(charges, 1);
  assert.equal(store.execute("key-1", "hash-b", fn).status, 409);
});

test("ETag conditional update prevents lost updates", () => {
  const resource = { id: 1, name: "a", version: 1, etag: '"v1"' };
  assert.equal(conditionalUpdate(resource, '"v0"', { name: "b" }).status, 412);
  const ok = conditionalUpdate(resource, '"v1"', { name: "b" });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.etag, '"v2"');
});

test("problem details shape", () => {
  assert.deepEqual(problem(422, "Validation failed", "price required"), {
    type: "about:blank", title: "Validation failed", status: 422, detail: "price required",
  });
});

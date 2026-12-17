import assert from "node:assert/strict";
import test from "node:test";
import { tenantContextFromClaims, createScopedRepo, createQuota } from "./multitenant-saas-capstone/tenant.mjs";

test("cross-tenant access looks like not-found", () => {
  const repo = createScopedRepo([{ id: "1", tenantId: "a", name: "A doc" }]);
  const ctxB = tenantContextFromClaims({ tenantId: "b", userId: "u2" });
  assert.equal(repo.get(ctxB, "1"), null);
  assert.deepEqual(repo.list(ctxB), []);
});

test("server stamps tenant on insert, client cannot forge", () => {
  const rows = [];
  const repo = createScopedRepo(rows);
  const ctxA = tenantContextFromClaims({ tenantId: "a", userId: "u1" });
  const stored = repo.insert(ctxA, { id: "2", tenantId: "b", name: "forged" });
  assert.equal(stored.tenantId, "a");
});

test("per-tenant quota blocks noisy neighbor only", () => {
  const consume = createQuota({ limits: { free: 2 } });
  const a = { tenantId: "a", plan: "free" };
  const b = { tenantId: "b", plan: "free" };
  assert.equal(consume(a).allowed, true);
  assert.equal(consume(a).allowed, true);
  assert.equal(consume(a).allowed, false);
  assert.equal(consume(b).allowed, true);
});

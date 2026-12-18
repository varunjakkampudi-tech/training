import assert from "node:assert/strict";
import test from "node:test";
import { tenantContextFromClaims, createScopedRepo, createQuota } from "./multitenant-saas-capstone/tenant.mjs";

// One context shape from the factory — tenant, user, roles and plan — is
// what the repository and quota both consume.
const ctxFor = (tenantId, plan = "free") =>
  tenantContextFromClaims({ tenantId, userId: `user-${tenantId}`, roles: ["member"], plan });

test("cross-tenant access looks like not-found", () => {
  const repo = createScopedRepo([{ id: "1", tenantId: "a", name: "A doc" }]);
  const ctxB = ctxFor("b");
  assert.equal(repo.get(ctxB, "1"), null);
  assert.deepEqual(repo.list(ctxB), []);
  assert.equal(repo.get(ctxFor("a"), "1").name, "A doc");
});

test("server stamps tenant on insert, client cannot forge", () => {
  const rows = [];
  const repo = createScopedRepo(rows);
  const stored = repo.insert(ctxFor("a"), { id: "2", tenantId: "b", name: "forged" });
  assert.equal(stored.tenantId, "a");
});

test("tenant context is required and validated", () => {
  for (const claims of [
    undefined,
    null,
    {},
    { userId: "u1", plan: "free" },
    { tenantId: null, userId: "u1", plan: "free" },
    { tenantId: " ", userId: "u1", plan: "free" },
    { tenantId: "a", plan: "free" },
    { tenantId: "a", userId: "u1" }, // plan is part of the context; no default
    { tenantId: "a", userId: "u1", plan: null },
    { tenantId: "a", userId: "u1", plan: "free", roles: "admin" },
  ]) {
    assert.throws(() => tenantContextFromClaims(claims), /missing tenant context/, JSON.stringify(claims));
  }
  const ctx = ctxFor("a");
  assert.deepEqual({ ...ctx, roles: [...ctx.roles] }, {
    tenantId: "a",
    userId: "user-a",
    roles: ["member"],
    plan: "free",
  });
  assert.equal(Object.isFrozen(ctx), true);
});

test("repository and quota refuse missing context instead of leaking or allowing", () => {
  const repo = createScopedRepo([{ id: "1", tenantId: undefined, name: "orphan" }]);
  const consume = createQuota({ limits: { free: 2 } });
  for (const ctx of [undefined, null, {}, { tenantId: "a" }, { tenantId: null, userId: "u", plan: "free" }]) {
    assert.throws(() => repo.list(ctx), /missing tenant context/);
    assert.throws(() => repo.get(ctx, "1"), /missing tenant context/);
    assert.throws(() => repo.insert(ctx, { id: "2" }), /missing tenant context/);
    assert.throws(() => consume(ctx), /missing tenant context/);
  }
});

test("per-tenant quota blocks noisy neighbor only", () => {
  const consume = createQuota({ limits: { free: 2, pro: 5 } });
  const a = ctxFor("a");
  const b = ctxFor("b");
  assert.equal(consume(a).allowed, true);
  assert.equal(consume(a).allowed, true);
  assert.equal(consume(a).allowed, false);
  assert.equal(consume(b).allowed, true);
  // The plan carried by the context selects the limit.
  const c = ctxFor("c", "pro");
  for (let i = 0; i < 5; i++) assert.equal(consume(c).allowed, true);
  assert.equal(consume(c).allowed, false);
});

test("quota fails closed on unknown plan, invalid units and bad limits", () => {
  const consume = createQuota({ limits: { free: 2 } });
  // Unknown plan denies; it must not fall back to another plan's limit.
  assert.deepEqual(consume(ctxFor("a", "enterprise")), {
    allowed: false,
    used: 0,
    limit: 0,
    reason: "unknown-plan",
  });
  const a = ctxFor("a");
  for (const units of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, "1", null]) {
    assert.equal(consume(a, units).allowed, false, `units=${String(units)}`);
  }
  // Denied attempts consumed nothing.
  assert.equal(consume(a, 2).allowed, true);
  assert.equal(consume(a).allowed, false);
  // A zero limit denies everything.
  assert.equal(createQuota({ limits: { free: 0 } })(ctxFor("z")).allowed, false);
  // Unusable limit configuration is rejected up front, never "unlimited".
  for (const input of [undefined, {}, { limits: {} }, { limits: { free: Number.NaN } }, { limits: { free: -1 } }, { limits: { free: "2" } }]) {
    assert.throws(() => createQuota(input), /valid quota limits required/, JSON.stringify(input));
  }
});

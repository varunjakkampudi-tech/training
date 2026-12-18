import assert from "node:assert/strict";
import test from "node:test";
import { authorize, applyProfileUpdate, securityHeaders, sessionCookie } from "./appsec-capstone/guard.mjs";

test("BOLA blocked, cross-tenant hides existence", () => {
  const res = { ownerId: "u1", tenantId: "t1" };
  assert.equal(authorize({ user: { id: "u2", tenantId: "t1", role: "user" }, resource: res, action: "read" }).status, 403);
  assert.equal(authorize({ user: { id: "u1", tenantId: "t2" }, resource: res, action: "read" }).status, 404);
  assert.equal(authorize({ user: { id: "u1", tenantId: "t1" }, resource: res, action: "write" }).allow, true);
});

test("missing or null identity, owner or tenant always denies", () => {
  const res = { ownerId: "u1", tenantId: "t1" };
  const user = { id: "u1", tenantId: "t1" };
  for (const action of ["read", "write"]) {
    // No user at all, and users with missing/null/blank id or tenant.
    assert.equal(authorize({ resource: res, action }).allow, false);
    assert.equal(authorize({ user: null, resource: res, action }).status, 401);
    assert.equal(authorize({ user: {}, resource: res, action }).allow, false);
    assert.equal(authorize({ user: { id: null, tenantId: "t1" }, resource: res, action }).allow, false);
    assert.equal(authorize({ user: { id: "u1", tenantId: null }, resource: res, action }).allow, false);
    assert.equal(authorize({ user: { id: " ", tenantId: "t1" }, resource: res, action }).allow, false);
    // Missing/null owner or tenant on the resource.
    assert.equal(authorize({ user, action }).allow, false);
    assert.equal(authorize({ user, resource: null, action }).status, 404);
    assert.equal(authorize({ user, resource: {}, action }).allow, false);
    assert.equal(authorize({ user, resource: { ownerId: null, tenantId: "t1" }, action }).allow, false);
    assert.equal(authorize({ user, resource: { ownerId: "u1", tenantId: null }, action }).allow, false);
    // Absence must never "match" absence on the other side.
    assert.equal(authorize({ user: {}, resource: {}, action }).allow, false);
    assert.equal(
      authorize({ user: { id: null, tenantId: null }, resource: { ownerId: null, tenantId: null }, action }).allow,
      false,
    );
  }
  assert.equal(authorize().allow, false);
  assert.equal(authorize(null).allow, false);
});

test("cross-tenant denies owner and admin; unknown action denies", () => {
  const res = { ownerId: "u1", tenantId: "t1" };
  for (const action of ["read", "write"]) {
    assert.equal(authorize({ user: { id: "u1", tenantId: "t2" }, resource: res, action }).status, 404);
    assert.equal(
      authorize({ user: { id: "root", tenantId: "t2", role: "admin" }, resource: res, action }).status,
      404,
    );
  }
  // Same-tenant admin may read but not write another user's resource.
  assert.equal(authorize({ user: { id: "root", tenantId: "t1", role: "admin" }, resource: res, action: "read" }).allow, true);
  assert.equal(authorize({ user: { id: "root", tenantId: "t1", role: "admin" }, resource: res, action: "write" }).allow, false);
  assert.equal(authorize({ user: { id: "u1", tenantId: "t1" }, resource: res, action: "delete" }).allow, false);
  assert.equal(authorize({ user: { id: "u1", tenantId: "t1" }, resource: res }).allow, false);
});

test("mass assignment ignored", () => {
  const next = applyProfileUpdate({ name: "A", role: "user" }, { name: "B", role: "admin", isAdmin: true });
  assert.equal(next.name, "B");
  assert.equal(next.role, "user");
  assert.equal("isAdmin" in next, false);
});

test("headers and cookie flags", () => {
  assert.match(securityHeaders()["Content-Security-Policy"], /default-src 'self'/);
  assert.match(sessionCookie("x"), /HttpOnly; Secure; SameSite=Lax/);
});

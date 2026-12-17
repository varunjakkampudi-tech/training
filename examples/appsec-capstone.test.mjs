import assert from "node:assert/strict";
import test from "node:test";
import { authorize, applyProfileUpdate, securityHeaders, sessionCookie } from "./appsec-capstone/guard.mjs";

test("BOLA blocked, cross-tenant hides existence", () => {
  const res = { ownerId: "u1", tenantId: "t1" };
  assert.equal(authorize({ user: { id: "u2", tenantId: "t1", role: "user" }, resource: res, action: "read" }).status, 403);
  assert.equal(authorize({ user: { id: "u1", tenantId: "t2" }, resource: res, action: "read" }).status, 404);
  assert.equal(authorize({ user: { id: "u1", tenantId: "t1" }, resource: res, action: "write" }).allow, true);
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

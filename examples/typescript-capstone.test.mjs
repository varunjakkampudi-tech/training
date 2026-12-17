import assert from "node:assert/strict";
import test from "node:test";
import {
  applyPatch,
  can,
  describe,
  fetchUser,
  parseUser,
} from "./typescript-capstone/api-client.ts";

const valid = { id: "u1", name: "  Asha  ", email: "asha@example.com", role: "member" };

test("parseUser validates unknown input at the boundary", () => {
  const result = parseUser(valid);
  assert.equal(result.ok, true);
  assert.equal(result.value.name, "Asha");
  assert.equal(parseUser(null).ok, false);
  assert.equal(parseUser({ ...valid, email: "nope" }).ok, false);
  assert.equal(parseUser({ ...valid, role: "owner" }).ok, false);
});

test("permissions, patching, and exhaustive describe", () => {
  const user = parseUser(valid).value;
  assert.equal(can(user, "write"), true);
  assert.equal(can(user, "delete"), false);
  const patched = applyPatch(user, { role: "admin" });
  assert.equal(patched.id, user.id);
  assert.equal(can(patched, "delete"), true);
  assert.equal(describe({ ok: true, value: user }), "Asha (member)");
  assert.equal(describe({ ok: false, error: "x" }), "error: x");
});

test("fetchUser converts transport failure into Result", async () => {
  const ok = await fetchUser("u1", async () => valid);
  assert.equal(ok.ok, true);
  const failed = await fetchUser("u1", async () => {
    throw new Error("offline");
  });
  assert.deepEqual(failed, { ok: false, error: "offline" });
});

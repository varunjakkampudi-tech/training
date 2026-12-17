import assert from "node:assert/strict";
import test from "node:test";
import { decodeTicket, findById, readTicket } from "../dist/tickets.js";

const response = (status, body) => ({
  status,
  async text() { return body; }
});

test("decodes unknown JSON and copies only the declared contract", () => {
  const result = decodeTicket({
    id: " T-1 ", lane: "access", title: " Restore login ", admin: true
  });
  assert.deepEqual(result, {
    ok: true,
    value: { id: "T-1", lane: "access", title: "Restore login" }
  });
  assert.equal("admin" in result.value, false);
});

test("rejects null, arrays, missing fields and unknown literal values", () => {
  for (const input of [
    null,
    [],
    { id: "T-1", lane: "internal", title: "Unknown lane" },
    { id: " ", lane: "access", title: "Blank id" },
    { id: "T-1", lane: "billing", title: " " },
    Object.create({ id: "T-1", lane: "access", title: "Inherited" })
  ]) {
    assert.deepEqual(decodeTicket(input), { ok: false, error: "invalid-ticket" });
  }
});

test("separates not-found and other HTTP errors before reading a body", async () => {
  const neverRead = { status: 503, async text() { throw new Error("must not read"); } };
  assert.deepEqual(await readTicket({ ...neverRead, status: 404 }), { ok: false, error: "not-found" });
  assert.deepEqual(await readTicket(neverRead), { ok: false, error: "http" });
});

test("reports malformed JSON separately from valid but invalid data", async () => {
  assert.deepEqual(await readTicket(response(200, "{")), { ok: false, error: "invalid-json" });
  assert.deepEqual(
    await readTicket(response(200, JSON.stringify({ id: "T-1", lane: "future", title: "New" }))),
    { ok: false, error: "invalid-ticket" }
  );
});

test("returns a trusted ticket only after a successful response and decode", async () => {
  assert.deepEqual(
    await readTicket(response(200, JSON.stringify({ id: "T-9", lane: "billing", title: "Refund" }))),
    { ok: true, value: { id: "T-9", lane: "billing", title: "Refund" } }
  );
});

test("generic lookup preserves extra fields and makes missing explicit", () => {
  const incident = {
    id: "T-3", lane: "access", title: "Outage", incidentId: "INC-42"
  };
  const index = new Map([[incident.id, incident]]);
  const found = findById(index, incident.id);
  assert.equal(found.ok && found.value.incidentId, "INC-42");
  assert.deepEqual(findById(index, "missing"), { ok: false, error: "not-found" });
});

import assert from "node:assert/strict";
import test from "node:test";
import { createAutocomplete } from "./frontend-system-design-capstone/autocomplete.mjs";

test("cache avoids refetch and normalizes case", async () => {
  let calls = 0;
  const ac = createAutocomplete({ fetchSuggestions: async (q) => { calls++; return [q + " result"]; } });
  assert.deepEqual(await ac.query("Rea"), ["rea result"]);
  assert.deepEqual(await ac.query("rea"), ["rea result"]);
  assert.equal(calls, 1);
});

test("stale response discarded by sequence guard", async () => {
  const resolvers = [];
  const ac = createAutocomplete({ fetchSuggestions: (q) => new Promise((r) => resolvers.push(() => r([q]))) });
  const first = ac.query("a");
  const second = ac.query("ab");
  resolvers[1](); // newer resolves first
  assert.deepEqual(await second, ["ab"]);
  resolvers[0](); // stale resolves late
  assert.equal(await first, null);
});

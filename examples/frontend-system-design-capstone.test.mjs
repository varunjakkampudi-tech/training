import assert from "node:assert/strict";
import test from "node:test";
import { createAutocomplete } from "./frontend-system-design-capstone/autocomplete.mjs";

const flush = () => new Promise((resolve) => setImmediate(resolve));

// Manually fired timers so debounce windows can be held open deterministically.
function fakeTimers() {
  let nextId = 1;
  const pending = new Map();
  return {
    setTimeout(fn) { const id = nextId++; pending.set(id, fn); return id; },
    clearTimeout(id) { pending.delete(id); },
    fire() { const fns = [...pending.values()]; pending.clear(); for (const fn of fns) fn(); },
  };
}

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

test("clearing supersedes an in-flight fetch", async () => {
  let resolveFetch, seenSignal;
  const ac = createAutocomplete({
    fetchSuggestions: (q, { signal }) => {
      seenSignal = signal;
      return new Promise((r) => { resolveFetch = () => r([q]); });
    },
  });
  const stale = ac.query("ab");
  assert.deepEqual(await ac.query("   "), []); // cleared: newest intent
  assert.equal(seenSignal.aborted, true);
  resolveFetch(); // earlier fetch lands after the clear
  assert.equal(await stale, null);
});

test("cache hit supersedes an in-flight fetch", async () => {
  let resolveSlow, seenSignal;
  const ac = createAutocomplete({
    fetchSuggestions: (q, { signal }) => {
      if (q === "a") return Promise.resolve(["a result"]);
      seenSignal = signal;
      return new Promise((r) => { resolveSlow = () => r([q]); });
    },
  });
  assert.deepEqual(await ac.query("a"), ["a result"]); // prime the cache
  const stale = ac.query("ab"); // slow, uncached
  assert.deepEqual(await ac.query("a"), ["a result"]); // cache hit is newest
  assert.equal(seenSignal.aborted, true);
  resolveSlow();
  assert.equal(await stale, null);
});

test("superseded fetch rejection is stale, not an error or empty result", async () => {
  let rejectFetch;
  const ac = createAutocomplete({
    fetchSuggestions: () => new Promise((_, reject) => { rejectFetch = reject; }),
  });
  const stale = ac.query("ab");
  assert.deepEqual(await ac.query(""), []);
  rejectFetch(new Error("aborted"));
  assert.equal(await stale, null);
});

test("current-generation fetch error still propagates", async () => {
  const ac = createAutocomplete({
    fetchSuggestions: async () => { throw new Error("network down"); },
  });
  await assert.rejects(ac.query("ab"), /network down/);
});

test("onInput: clear during debounce window suppresses in-flight result", async () => {
  const timers = fakeTimers();
  const deliveries = [];
  let resolveFetch, seenSignal;
  const ac = createAutocomplete({
    debounceMs: 200,
    timers,
    fetchSuggestions: (q, { signal }) => {
      seenSignal = signal;
      return new Promise((r) => { resolveFetch = () => r([q]); });
    },
  });
  ac.onInput("ab", (r) => deliveries.push(r));
  timers.fire(); // debounce elapsed, fetch in flight
  ac.onInput("", (r) => deliveries.push(r)); // user clears before it lands
  assert.equal(seenSignal.aborted, true);
  resolveFetch();
  await flush();
  assert.deepEqual(deliveries, []); // stale "ab" never delivered
  timers.fire(); // cleared input's own debounce
  await flush();
  assert.deepEqual(deliveries, [[]]);
});

test("onInput: typing a cached query suppresses in-flight result", async () => {
  const timers = fakeTimers();
  const deliveries = [];
  let resolveSlow;
  const ac = createAutocomplete({
    debounceMs: 200,
    timers,
    fetchSuggestions: (q) => (q === "a"
      ? Promise.resolve(["a result"])
      : new Promise((r) => { resolveSlow = () => r([q]); })),
  });
  assert.deepEqual(await ac.query("a"), ["a result"]); // prime the cache
  ac.onInput("ab", (r) => deliveries.push(r));
  timers.fire(); // slow fetch in flight
  ac.onInput("a", (r) => deliveries.push(r)); // back to a cached query
  resolveSlow();
  await flush();
  assert.deepEqual(deliveries, []); // stale "ab" never delivered
  timers.fire();
  await flush();
  assert.deepEqual(deliveries, [["a result"]]);
});

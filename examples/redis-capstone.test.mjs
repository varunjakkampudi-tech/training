import assert from "node:assert/strict";
import test from "node:test";
import { createCacheAside, slidingWindowLimiter } from "./redis-capstone/cache.mjs";

test("stampede: concurrent misses load once", async () => {
  let loads = 0;
  const cache = createCacheAside({ store: new Map(), load: async () => { loads++; return "v"; }, jitter: () => 0 });
  const [a, b] = await Promise.all([cache.get("k"), cache.get("k")]);
  assert.equal(a, "v"); assert.equal(b, "v"); assert.equal(loads, 1);
});

test("negative caching + invalidate", async () => {
  let loads = 0;
  const cache = createCacheAside({ store: new Map(), load: async () => { loads++; return null; }, jitter: () => 0 });
  assert.equal(await cache.get("missing"), null);
  assert.equal(await cache.get("missing"), null);
  assert.equal(loads, 1);
  cache.invalidate("missing");
  await cache.get("missing");
  assert.equal(loads, 2);
});

test("sliding window rate limit", () => {
  let t = 0;
  const allow = slidingWindowLimiter({ limit: 2, windowMs: 1000, now: () => t });
  assert.equal(allow("u"), true);
  assert.equal(allow("u"), true);
  assert.equal(allow("u"), false);
  t = 1001;
  assert.equal(allow("u"), true);
});

// A load that started before an invalidation may hold pre-write data.
// It must neither refill the cache nor be joined by later readers.
function deferredLoads() {
  const pending = [];
  let loads = 0;
  const load = () => {
    loads++;
    return new Promise((resolve, reject) => pending.push({ resolve, reject }));
  };
  return { load, pending, loads: () => loads };
}

test("stale refill after invalidation does not resurrect the old value", async () => {
  const { load, pending, loads } = deferredLoads();
  const store = new Map();
  const cache = createCacheAside({ store, load, jitter: () => 0 });
  const first = cache.get("k"); // miss, load starts
  cache.invalidate("k"); // a write lands while the load is in flight
  pending[0].resolve("stale");
  assert.equal(await first, "stale"); // that read began before the write
  assert.equal(store.has("k"), false); // but it must not refill the cache
  const second = cache.get("k");
  assert.equal(loads(), 2); // next reader loads again instead of seeing stale
  pending[1].resolve("fresh");
  assert.equal(await second, "fresh");
  assert.equal(await cache.get("k"), "fresh");
  assert.equal(loads(), 2);
});

test("get after invalidation does not join the pre-invalidation load", async () => {
  const { load, pending, loads } = deferredLoads();
  const cache = createCacheAside({ store: new Map(), load, jitter: () => 0 });
  const first = cache.get("k");
  cache.invalidate("k");
  const second = cache.get("k"); // must start a fresh load, not join the old one
  assert.equal(loads(), 2);
  pending[1].resolve("fresh");
  assert.equal(await second, "fresh");
  pending[0].resolve("stale"); // old load finishes last
  assert.equal(await first, "stale");
  assert.equal(await cache.get("k"), "fresh"); // and cannot overwrite the fresh entry
  assert.equal(loads(), 2);
});

test("repeated invalidation during one load still blocks the refill", async () => {
  const { load, pending, loads } = deferredLoads();
  const store = new Map();
  const cache = createCacheAside({ store, load, jitter: () => 0 });
  const first = cache.get("k");
  cache.invalidate("k");
  cache.invalidate("k");
  pending[0].resolve("stale");
  await first;
  assert.equal(store.has("k"), false);
  const second = cache.get("k");
  pending[1].resolve("fresh");
  assert.equal(await second, "fresh");
  assert.equal(loads(), 2);
});

test("a failed load is not cached and the next get retries", async () => {
  const { load, pending, loads } = deferredLoads();
  const cache = createCacheAside({ store: new Map(), load, jitter: () => 0 });
  const first = cache.get("k");
  pending[0].reject(new Error("origin down"));
  await assert.rejects(first, /origin down/);
  const second = cache.get("k");
  assert.equal(loads(), 2);
  pending[1].resolve("v");
  assert.equal(await second, "v");
});

test("invalidation after the fresh load lands still blocks the slow stale load", async () => {
  const { load, pending, loads } = deferredLoads();
  const store = new Map();
  const cache = createCacheAside({ store, load, jitter: () => 0 });
  const first = cache.get("k");
  cache.invalidate("k");
  const second = cache.get("k");
  pending[1].resolve("fresh");
  assert.equal(await second, "fresh");
  cache.invalidate("k"); // another write; the stale load is still running
  pending[0].resolve("stale");
  assert.equal(await first, "stale");
  assert.equal(store.has("k"), false);
  const third = cache.get("k");
  assert.equal(loads(), 3);
  pending[2].resolve("newest");
  assert.equal(await third, "newest");
});

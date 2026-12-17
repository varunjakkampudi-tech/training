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

// Redis capstone core: cache-aside with stampede protection,
// negative caching, TTL jitter, sliding-window rate limit.
// In-memory stand-in for Redis commands; semantics mirror Redis.
export function createCacheAside({ store, load, ttlMs = 60000, negativeTtlMs = 5000, now = Date.now, jitter = Math.random }) {
  const inflight = new Map(); // key -> { generation, promise }
  // Per-key generation, bumped by invalidate() while a load is in
  // flight. A load may only refill the cache if the generation is
  // unchanged since it started: otherwise it may hold a value read
  // before the write that invalidated the key, and refilling would
  // resurrect stale data until the TTL expires. Entries are dropped
  // once no load is in flight, so the map cannot grow without bound.
  const generations = new Map();
  const generationOf = (key) => generations.get(key) ?? 0;
  // Loads still running per key, including ones superseded by a newer
  // generation. The generation must survive until the last of them
  // finishes: resetting it early would let a slow stale load refill.
  const active = new Map();

  async function get(key) {
    const hit = store.get(key);
    if (hit && hit.expiresAt > now()) return hit.value; // may be null (negative)
    const generation = generationOf(key);
    const pending = inflight.get(key);
    // Join only a load started in the current generation. A load from
    // before an invalidation may return pre-write data, so a get()
    // after invalidate() must start (or join) a fresh load instead.
    if (pending && pending.generation === generation) return pending.promise;
    const entry = { generation, promise: null };
    entry.promise = (async () => {
      const value = await load(key);
      if (generationOf(key) === generation) {
        const base = value === null ? negativeTtlMs : ttlMs;
        store.set(key, { value, expiresAt: now() + base + Math.floor(jitter() * base * 0.1) });
      }
      // The caller that started this load still receives its value:
      // that read began before the invalidation. It is simply never
      // written back into the cache.
      return value;
    })();
    inflight.set(key, entry);
    active.set(key, (active.get(key) ?? 0) + 1);
    try {
      return await entry.promise;
    } finally {
      if (inflight.get(key) === entry) inflight.delete(key);
      const remaining = (active.get(key) ?? 1) - 1;
      if (remaining > 0) active.set(key, remaining);
      else { active.delete(key); generations.delete(key); }
    }
  }

  function invalidate(key) { // delete-on-write
    store.delete(key);
    // Only a load still running can refill stale data, so only then
    // does the generation need to move.
    if (active.has(key)) generations.set(key, generationOf(key) + 1);
  }
  return { get, invalidate };
}

export function slidingWindowLimiter({ limit, windowMs, now = Date.now }) {
  const hits = new Map(); // sorted-set stand-in
  return function allow(id) {
    const t = now();
    const list = (hits.get(id) ?? []).filter((ts) => ts > t - windowMs);
    if (list.length >= limit) { hits.set(id, list); return false; }
    list.push(t); hits.set(id, list); return true;
  };
}

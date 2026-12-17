// Redis capstone core: cache-aside with stampede protection,
// negative caching, TTL jitter, sliding-window rate limit.
// In-memory stand-in for Redis commands; semantics mirror Redis.
export function createCacheAside({ store, load, ttlMs = 60000, negativeTtlMs = 5000, now = Date.now, jitter = Math.random }) {
  const inflight = new Map();
  async function get(key) {
    const hit = store.get(key);
    if (hit && hit.expiresAt > now()) return hit.value; // may be null (negative)
    if (inflight.has(key)) return inflight.get(key); // stampede guard
    const promise = (async () => {
      const value = await load(key);
      const base = value === null ? negativeTtlMs : ttlMs;
      store.set(key, { value, expiresAt: now() + base + Math.floor(jitter() * base * 0.1) });
      return value;
    })();
    inflight.set(key, promise);
    try { return await promise; } finally { inflight.delete(key); }
  }
  function invalidate(key) { store.delete(key); } // delete-on-write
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

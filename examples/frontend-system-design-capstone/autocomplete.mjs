// Frontend SD capstone: autocomplete controller core.
// Debounce + abort stale + LRU cache + generation guard.
//
// Generation rule: every new intent supersedes all earlier work, including
// intents that need no fetch. Clearing the input and hitting the cache are
// transitions too: if they did not advance the generation, a slower earlier
// fetch would still look current when it resolved and would overwrite the
// cleared / cached state. So query() and onInput() both invalidate first.
export function createAutocomplete({ fetchSuggestions, debounceMs = 200, cacheSize = 50, timers = { setTimeout, clearTimeout } }) {
  const cache = new Map();
  let timer = null;
  let generation = 0;
  let controller = null;

  // Advance the generation and cancel any in-flight fetch. Returns the new
  // generation, which the caller captures to recognise its own result.
  function invalidate() {
    generation += 1;
    controller?.abort();
    controller = null;
    return generation;
  }

  async function query(text) {
    // Invalidate before the empty/cache branches, not only before fetching:
    // those branches return immediately, and an earlier fetch must not be
    // allowed to land after them.
    const myGeneration = invalidate();
    const key = text.trim().toLowerCase();
    if (!key) return [];
    if (cache.has(key)) {
      const value = cache.get(key);
      cache.delete(key); cache.set(key, value); // LRU touch
      return value;
    }
    controller = new AbortController();
    let results;
    try {
      results = await fetchSuggestions(key, { signal: controller.signal });
    } catch (error) {
      // A superseded fetch commonly rejects because it was aborted. That is
      // not an error for the current intent, and it must not be delivered
      // as an empty result over newer state: report it as stale (null).
      if (myGeneration !== generation) return null;
      throw error;
    }
    if (myGeneration !== generation) return null; // stale response, discard
    cache.set(key, results);
    if (cache.size > cacheSize) cache.delete(cache.keys().next().value);
    return results;
  }

  function onInput(text, onResults) {
    timers.clearTimeout(timer);
    // Invalidate at keystroke time, not only when the debounce fires.
    // Otherwise a fetch already in flight could resolve during the debounce
    // window -- after the user cleared the box or typed a cached query --
    // and be delivered as if it still matched the input.
    invalidate();
    timer = timers.setTimeout(async () => {
      const results = await query(text).catch(() => []);
      if (results !== null) onResults(results);
    }, debounceMs);
  }

  return { query, onInput, cacheSizeNow: () => cache.size };
}

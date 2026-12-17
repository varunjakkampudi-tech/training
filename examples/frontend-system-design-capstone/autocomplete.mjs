// Frontend SD capstone: autocomplete controller core.
// Debounce + abort stale + LRU cache + race guard.
export function createAutocomplete({ fetchSuggestions, debounceMs = 200, cacheSize = 50, timers = { setTimeout, clearTimeout } }) {
  const cache = new Map();
  let timer = null;
  let seq = 0;
  let controller = null;

  async function query(text) {
    const key = text.trim().toLowerCase();
    if (!key) return [];
    if (cache.has(key)) {
      const value = cache.get(key);
      cache.delete(key); cache.set(key, value); // LRU touch
      return value;
    }
    const mySeq = ++seq;
    controller?.abort();
    controller = new AbortController();
    const results = await fetchSuggestions(key, { signal: controller.signal });
    if (mySeq !== seq) return null; // stale response, discard
    cache.set(key, results);
    if (cache.size > cacheSize) cache.delete(cache.keys().next().value);
    return results;
  }

  function onInput(text, onResults) {
    timers.clearTimeout(timer);
    timer = timers.setTimeout(async () => {
      const results = await query(text).catch(() => []);
      if (results !== null) onResults(results);
    }, debounceMs);
  }

  return { query, onInput, cacheSizeNow: () => cache.size };
}

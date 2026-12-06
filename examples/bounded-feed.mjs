export function pageOf(rows, requested, size = 40) {
  if (!Array.isArray(rows) || !Number.isSafeInteger(size) || size < 1) {
    throw new TypeError('Expected rows and a positive integer page size');
  }
  const totalPages = Math.max(1, Math.ceil(rows.length / size));
  const page = Math.max(1, Math.min(totalPages, Number.isSafeInteger(requested) ? requested : 1));
  const offset = (page - 1) * size;
  const items = rows.slice(offset, offset + size);
  return {
    page, totalPages, items,
    first: items.length ? offset + 1 : 0,
    last: offset + items.length,
    previousDisabled: page === 1,
    nextDisabled: page === totalPages,
  };
}

export function median(samples) {
  if (!Array.isArray(samples) || !samples.length || samples.some(n => !Number.isFinite(n))) {
    throw new TypeError('Expected at least one finite sample');
  }
  const ordered = [...samples].sort((a, b) => a - b);
  const mid = Math.floor(ordered.length / 2);
  return ordered.length % 2 ? ordered[mid] : (ordered[mid - 1] + ordered[mid]) / 2;
}

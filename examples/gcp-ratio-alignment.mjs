// Local worksheet over one synthetic, explicitly selected window.
// Inputs are already aligned counts, not cumulative counters or sampled rates.
export function errorRatio({ revisions, start, end, bad, total }) {
  const scope = new Set(revisions);
  if (!scope.size || scope.size !== revisions.length ||
      !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= end) {
    return { state: "unknown" };
  }
  function index(rows) {
    const counts = new Map();
    for (const row of rows) {
      if (row.start !== start || row.end !== end || !scope.has(row.revision) ||
          counts.has(row.revision) || !Number.isSafeInteger(row.count) || row.count < 0) {
        return null;
      }
      counts.set(row.revision, row.count);
    }
    return counts.size === scope.size ? counts : null;
  }
  const failures = index(bad);
  const requests = index(total);
  if (!failures || !requests) return { state: "unknown" };

  let badCount = 0;
  let requestCount = 0;
  for (const revision of scope) {
    const f = failures.get(revision);
    const n = requests.get(revision);
    if (f > n) return { state: "unknown" };
    badCount += f;
    requestCount += n;
  }
  if (!Number.isSafeInteger(badCount) || !Number.isSafeInteger(requestCount)) {
    return { state: "unknown" };
  }
  return requestCount === 0
    ? { state: "no-traffic" }
    : { state: "observed", failures: badCount, requests: requestCount, ratio: badCount / requestCount };
}

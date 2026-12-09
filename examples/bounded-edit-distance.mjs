/** Thresholded Levenshtein distance over NFC-normalized Unicode code points. */
export function boundedEditDistance(left, right, limit) {
  if (typeof left !== 'string' || typeof right !== 'string')
    throw new TypeError('Expected two strings');
  if (!Number.isSafeInteger(limit) || limit < 0)
    throw new RangeError('Expected a non-negative safe integer limit');

  let a = Array.from(left.normalize('NFC'));
  let b = Array.from(right.normalize('NFC'));
  if (a.length < b.length) [a, b] = [b, a];
  const n = a.length;
  const m = b.length;
  const result = (distance, visitedCells = 0, rowWidth = 0) =>
    ({ distance, visitedCells, rowWidth });
  if (n - m > limit) return result(null);
  if (m === 0) return result(n);

  const k = Math.min(limit, n);
  const outside = k + 1;
  const rowWidth = Math.min(m + 1, 2 * k + 1);
  let previous = new Uint32Array(rowWidth);
  let current = new Uint32Array(rowWidth);
  let prevLo = 0;
  let prevHi = Math.min(m,k);
  for (let j = 0; j <= prevHi; j++) previous[j] = j;
  let visited = prevHi + 1;

  for (let i = 1; i <= n; i++) {
    const lo = Math.max(0, i - k);
    const hi = Math.min(m, i + k);
    let best = outside;
    for (let j = lo; j <= hi; j++) {
      let value;
      if (j === 0) value = i;
      else {
        const deletion = (j >= prevLo && j <= prevHi ? previous[j-prevLo] : outside) + 1;
        const insertion = (j > lo ? current[j-lo-1] : outside) + 1;
        const diagonal = j-1 >= prevLo && j-1 <= prevHi ? previous[j-1-prevLo] : outside;
        const substitution = diagonal + (a[i-1] === b[j-1] ? 0 : 1);
        value = Math.min(outside,deletion,insertion,substitution);
      }
      current[j-lo] = value;
      best = Math.min(best,value);
      visited++;
    }
    // All paths to the final row cross this row; an over-budget path can't improve.
    if (best > k) return result(null,visited,rowWidth);
    [previous,current] = [current,previous];
    prevLo = lo;
    prevHi = hi;
  }
  const distance = previous[m-prevLo];
  return result(distance <= k ? distance : null,visited,rowWidth);
}

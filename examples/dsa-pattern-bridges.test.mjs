import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sortedPair, bestFixedWindow, prefixTotals, firstFeasible, hasCycle,
  reverseList, firstMissingId, nextStrictlyHigher, countFlags,
  mergeWindows, topKIndices, mergeSortedSources,
} from './dsa-pattern-bridges.mjs';

const cases = Array.from({ length: 625 }, (_, number) =>
  Array.from({ length: 4 }, (_, i) => Math.floor(number / 5 ** i) % 5 - 2));

test('pair, rolling window, prefix and next-greater match small independent scans', () => {
  for (const values of cases) {
    const sorted = [...values].sort((a, b) => a - b);
    const prefix = prefixTotals(values);
    for (let target = -5; target <= 5; target += 1) {
      const pair = sortedPair(sorted, target);
      assert.equal(Boolean(pair), sorted.some((a, i) => sorted.slice(i + 1).some((b) => a + b === target)));
      if (pair) {
        assert.ok(pair[0] < pair[1]);
        assert.equal(sorted[pair[0]] + sorted[pair[1]], target);
      }
    }
    for (let width = 1; width <= values.length; width += 1) {
      const expected = values.slice(width - 1).map((_, start) =>
        values.slice(start, start + width).reduce((a, b) => a + b, 0));
      assert.equal(bestFixedWindow(values, width), Math.max(...expected));
      expected.forEach((total, start) => assert.equal(prefix[start + width] - prefix[start], total));
    }
    assert.deepEqual(nextStrictlyHigher(values), values.map((value, i) =>
      values.findIndex((candidate, j) => j > i && candidate > value)));
    const ids = values.map((n) => n + 3);
    const snapshot = [...ids];
    assert.equal(firstMissingId(ids), [1, 2, 3, 4, 5].find((id) => !ids.includes(id)));
    assert.deepEqual(ids, snapshot);
  }
  assert.throws(() => bestFixedWindow([], 1), RangeError);
  assert.equal(sortedPair([], 0), null);
});

test('first feasible includes either boundary and rejects an infeasible upper bound', () => {
  for (let i = 0; i <= 100; i += 1) assert.equal(firstFeasible(0, 100, (x) => x >= i), i);
  assert.throws(() => firstFeasible(0, 4, () => false), RangeError);
  assert.equal(firstFeasible(Number.MAX_SAFE_INTEGER - 2, Number.MAX_SAFE_INTEGER,
    (x) => x >= Number.MAX_SAFE_INTEGER - 1), Number.MAX_SAFE_INTEGER - 1);
});

test('Floyd uses node identity and reversal keeps every node', () => {
  const tail = { value: 1, next: null };
  const head = { value: 1, next: tail };
  assert.equal(hasCycle(head), false);
  tail.next = head;
  assert.equal(hasCycle(head), true);
  tail.next = null;
  assert.equal(reverseList(head), tail);
  assert.equal(tail.next, head);
  assert.equal(head.next, null);
  assert.equal(reverseList(null), null);
});

test('bit counts match a radix-2 reference beyond signed 32-bit width', () => {
  for (let i = 0n; i <= 256n; i += 1n) {
    const value = i * 2n ** 60n + i;
    assert.equal(countFlags(value), value.toString(2).replaceAll('0', '').length);
  }
  assert.throws(() => countFlags(-1n), RangeError);
});

test('heap winners and sorted stream merge agree with sorting oracles', () => {
  for (const values of cases) {
    const order = values.map((_, index) => index).sort((a, b) => values[b] - values[a] || a - b);
    for (let k = 0; k <= 5; k += 1) assert.deepEqual(topKIndices(values, k), order.slice(0, k));
    const sources = [[values[0]], [], values.slice(1).sort((a, b) => a - b)];
    assert.deepEqual([...mergeSortedSources(sources)], [...values].sort((a, b) => a - b));
  }
  assert.throws(() => topKIndices([1], -1), RangeError);
  assert.deepEqual([...mergeSortedSources([])], []);
});

test('interval union preserves occupancy and makes adjacency policy explicit', () => {
  for (const values of cases) {
    const intervals = values.map((value, i) => [value, value + 1 + (i % 3)]);
    const covered = (ranges) =>
      Array.from({ length: 8 }, (_, i) => ranges.some(([a, b]) => a <= i - 2 && i - 2 < b));
    for (const adjacent of [true, false]) {
      const merged = mergeWindows(intervals, adjacent);
      assert.deepEqual(covered(merged), covered(intervals));
      assert.deepEqual(mergeWindows(merged, adjacent), merged);
    }
  }
  assert.deepEqual(mergeWindows([[1, 4], [3, 5], [5, 8]]), [[1, 5], [5, 8]]);
  assert.deepEqual(mergeWindows([[1, 4], [3, 5], [5, 8]], true), [[1, 8]]);
  assert.throws(() => mergeWindows([[2, 2]]), RangeError);
});

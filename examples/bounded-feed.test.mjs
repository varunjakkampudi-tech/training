import assert from 'node:assert/strict';
import { test } from 'node:test';
import { median, pageOf } from './bounded-feed.mjs';

const records = Array.from({ length: 1200 }, (_, i) => i + 1);
test('a 1,200-record feed exposes only a 40-item page', () => {
  const first = pageOf(records, 1);
  assert.equal(first.items.length, 40);
  assert.deepEqual([first.first, first.last, first.totalPages], [1, 40, 30]);
  assert.equal(first.previousDisabled, true);
  assert.equal(first.nextDisabled, false);
  const second = pageOf(records, 2);
  assert.deepEqual([second.first, second.last, second.items[0]], [41, 80, 41]);
});

test('out-of-range, empty, and partial pages preserve the bounds', () => {
  const last = pageOf(records, 500);
  assert.deepEqual([last.page, last.first, last.last, last.nextDisabled], [30, 1161, 1200, true]);
  assert.equal(pageOf(records, Number.NaN).page, 1);
  assert.deepEqual(pageOf([1, 2, 3], 2, 2).items, [3]);
  assert.deepEqual(pageOf([], 2),
    { page: 1, totalPages: 1, items: [], first: 0, last: 0, previousDisabled: true, nextDisabled: true });
});

test('reports a median without mutating the samples', () => {
  const samples = [9, 1, 5, 3];
  assert.equal(median(samples), 4);
  assert.equal(median([7, 1, 4]), 4);
  assert.deepEqual(samples, [9, 1, 5, 3]);
  assert.throws(() => median([]), TypeError);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boardReducer as reduce, initialRows, visibleCompleted } from './model.mjs';

const begin = (rows, id, operationId, next = true) => reduce(rows, { type: 'begin', id, operationId, next });

test('pending view updates without mutating the confirmed value', () => {
  const rows = begin(initialRows, 'A', 1);
  assert.equal(visibleCompleted(rows[0]), true);
  assert.equal(rows[0].completed, false);
  assert.equal(rows[1], initialRows[1]);
  assert.equal(initialRows[0].pending, null);
});

test('one failed row rolls back without reverting another confirmed row', () => {
  let rows = begin(begin(initialRows, 'A', 1), 'B', 2);
  rows = reduce(rows, { type: 'success', id: 'B', operationId: 2, completed: true });
  rows = reduce(rows, { type: 'failure', id: 'A', operationId: 1 });
  assert.deepEqual(rows.map(visibleCompleted), [false, true]);
  assert.match(rows[0].error, /Try again/);
  rows = begin(rows, 'A', 3);
  rows = reduce(rows, { type: 'success', id: 'A', operationId: 3, completed: true });
  assert.deepEqual(rows.map(visibleCompleted), [true, true]);
  assert.equal(rows[0].error, null);
});

test('duplicate start and stale completions cannot replace an active operation', () => {
  assert.equal(reduce(initialRows, { type: 'success', id: 'A', completed: true })[0], initialRows[0]);
  let rows = begin(initialRows, 'A', 1);
  assert.equal(begin(rows, 'A', 2, false)[0], rows[0]);
  rows = reduce(rows, { type: 'failure', id: 'A', operationId: 1 });
  rows = begin(rows, 'A', 2);
  assert.equal(reduce(rows, { type: 'success', id: 'A', operationId: 1, completed: false })[0], rows[0]);
});

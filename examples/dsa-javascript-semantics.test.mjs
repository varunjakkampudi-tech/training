import assert from 'node:assert/strict';
import test from 'node:test';
import {
  exactIntegerBoundary,
  iterativeSum,
  mapObjectKeyLookup,
  recursiveSum,
  setNumberSemantics,
  sortNumbersWithoutMutating,
} from './dsa-javascript-semantics.mjs';

test('Map object keys use reference identity, not matching object shape', () => {
  assert.deepEqual(mapObjectKeyLookup(), {
    sameObject: 'billing',
    sameShapeNewObject: undefined,
  });
});

test('Set treats NaN as one value and positive and negative zero as one value', () => {
  assert.equal(setNumberSemantics(), 2);
});

test('numeric sorting uses a comparator and leaves the input array unchanged', () => {
  const input = [8, 40, 5];
  assert.deepEqual(sortNumbersWithoutMutating(input), [5, 8, 40]);
  assert.deepEqual(input, [8, 40, 5]);
});

test('Number safe-integer boundary and BigInt arithmetic stay explicit', () => {
  assert.deepEqual(exactIntegerBoundary(), {
    maxSafe: 9007199254740991,
    nextIsSafe: false,
    bigintNext: 9007199254740992n,
  });
  assert.throws(() => 1n + 1, TypeError);
});

test('recursive and iterative sums agree on empty, signed, and duplicate values', () => {
  for (const values of [[], [-4], [3, -2, 5, 5]]) {
    assert.equal(recursiveSum(values), iterativeSum(values));
  }
  assert.equal(recursiveSum([3, -2, 5]), 6);
});

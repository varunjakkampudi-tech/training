import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { test } from 'node:test';
import { copyPreview, countBackingStores } from './buffer-cache-ownership.mjs';

test('retained views keep their full backing stores and share mutations', () => {
  const frame = Buffer.alloc(1024 * 1024, 7);
  const anotherFrame = Buffer.alloc(1024 * 1024, 9);
  const cached = [frame.subarray(0, 16), frame.subarray(16, 32), anotherFrame.subarray(0, 16)];

  assert.deepEqual(countBackingStores(cached), {
    logicalBytes: 48, distinctStores: 2, backingBytes: 2 * 1024 * 1024,
  });
  frame[0] = 13;
  assert.equal(cached[0][0], 13);
});

test('owned copies retain the requested bytes without retaining the frames', () => {
  const frame = Buffer.alloc(1024 * 1024, 7);
  const anotherFrame = Buffer.alloc(1024 * 1024, 9);
  const views = [frame.subarray(0, 16), frame.subarray(16, 32), anotherFrame.subarray(0, 16)];
  const cached = views.map(copyPreview);

  assert.deepEqual(cached, views);
  assert.deepEqual(countBackingStores(cached), {
    logicalBytes: 48, distinctStores: 3, backingBytes: 48,
  });
  frame[0] = 13;
  cached[1][1] = 21;
  assert.equal(cached[0][0], 7);
  assert.equal(frame[17], 7);
});

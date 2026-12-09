import assert from 'node:assert/strict';
import test from 'node:test';
import { threadId } from 'node:worker_threads';
import { probe } from './node-cpu-event-loop.mjs';

test('synchronous work and a microtask yield both defer the main-loop heartbeat', async () => {
  const inline = await probe('inline');
  const microtask = await probe('microtask');
  for (const observed of [inline, microtask]) {
    assert.equal(observed.threadId, threadId);
    assert.deepEqual(observed.events, ['cpu-start', 'first-chunk', 'cpu-done', 'heartbeat']);
    assert.equal(observed.result, inline.result);
  }
});
test('cooperative yield services a heartbeat but still executes both chunks on main', async () => {
  const observed = await probe('cooperative');
  assert.equal(observed.threadId, threadId);
  assert.deepEqual(observed.events, ['cpu-start', 'first-chunk', 'heartbeat', 'cpu-done']);
  assert.equal(observed.result, (await probe('inline')).result);
});
test('a real worker preserves the checksum and main can service a turn while the job is pending', async () => {
  const observed = await probe('worker');
  assert.notEqual(observed.threadId, threadId, 'computation must run off the main thread');
  assert.deepEqual(observed.events, ['cpu-start', 'first-chunk', 'heartbeat', 'cpu-done']);
  assert.equal(observed.result, (await probe('inline')).result);
});
test('worker exceptions and exits without a result reject instead of reporting success', async () => {
  await assert.rejects(probe('worker', { fault: 'error' }), /synthetic worker failure/);
  await assert.rejects(probe('worker', { fault: 'exit' }), /exited without a successful result: 0/);
});

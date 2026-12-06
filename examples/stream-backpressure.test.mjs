import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runStreamingLab } from './stream-backpressure.mjs';

test('a held writer stops the source before it materializes the full export', async () => {
  const result = await runStreamingLab({ count: 80 });
  const { blocked } = result;
  assert.equal(blocked.consumed, 0);
  assert.equal(blocked.sinkNeedsDrain, true);
  assert.equal(blocked.sourcePaused, true);
  assert.equal(blocked.produced, blocked.sourceQueued + blocked.sinkQueued);
  assert.ok(blocked.sourceQueued <= 3);
  assert.equal(blocked.sinkQueued, 2);
  assert.ok(blocked.produced < 80);
  assert.deepEqual(result.outcome, { status: 'completed' });
  assert.equal(result.produced, 80);
  assert.equal(result.consumed, 80);
  assert.equal(result.checksum, (80 * 81) / 2);
  assert.equal(result.sourceClosed, 1);
  assert.equal(result.sinkClosed, 1);
});

for (const [mode, status, code] of [
  ['cancel', 'cancelled', 'ABORT_ERR'],
  ['error', 'failed', 'SYNTHETIC_SINK'],
]) {
  test(`${mode} settles the parked write and releases both streams once`, async () => {
    const result = await runStreamingLab({ mode });
    assert.deepEqual(result.outcome, { status, code });
    assert.equal(result.produced, result.blocked.produced);
    assert.equal(result.consumed, 0);
    assert.equal(result.checksum, 0);
    assert.equal(result.sourceClosed, 1);
    assert.equal(result.sinkClosed, 1);
  });
}

test('invalid modes and input sizes fail before any pipeline starts', async () => {
  await assert.rejects(runStreamingLab({ mode: 'unknown' }), RangeError);
  await assert.rejects(runStreamingLab({ count: 1001 }), RangeError);
});

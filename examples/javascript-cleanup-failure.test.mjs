import { test } from 'node:test';
import assert from 'node:assert/strict';

async function withRelease(work, release) {
  let failure;
  let failed = false;
  try {
    return await work();
  } catch (error) {
    failed = true;
    failure = error;
    throw error;
  } finally {
    try {
      await release();
    } catch (cleanupError) {
      if (failed) {
        throw new AggregateError([failure, cleanupError], 'Work and release both failed');
      }
      throw cleanupError;
    }
  }
}

test('cleanup runs on success and its failure prevents false success', async () => {
  const order = [];
  assert.equal(await withRelease(async () => {
    order.push('work');
    return 42;
  }, async () => order.push('release')), 42);
  assert.deepEqual(order, ['work', 'release']);
  const cleanupError = Error('release failed');
  await assert.rejects(withRelease(async () => 42, async () => {
    throw cleanupError;
  }), error => error === cleanupError);
});

test('a successful release preserves the original rejection', async () => {
  const original = Error('work failed');
  await assert.rejects(withRelease(async () => {
    throw original;
  }, async () => {}), error => error === original);
});

test('a second failure does not hide the original, even for a falsy rejection', async () => {
  const cleanupError = Error('release failed');
  await assert.rejects(withRelease(async () => {
    throw undefined;
  }, async () => {
    throw cleanupError;
  }), error => {
    assert.ok(error instanceof AggregateError);
    assert.deepEqual(error.errors, [undefined, cleanupError]);
    return true;
  });
});

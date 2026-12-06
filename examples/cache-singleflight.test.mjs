import assert from 'node:assert/strict';
import test from 'node:test';
import { createSingleFlight } from './cache-singleflight.mjs';

function gate() {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

test('16 cold readers produce 16 origin calls without coalescing and one with it', async () => {
  for (const coalescing of [false, true]) {
    const shared = createSingleFlight();
    const release = gate();
    const cache = new Map();
    const key = 'tenant:demo:inventory:v1:42';
    let originReads = 0;
    const refill = async () => {
      if (cache.has(key)) return cache.get(key);
      originReads += 1;
      await release.promise;
      cache.set(key, 7);
      return 7;
    };
    const read = () => (coalescing ? shared(key, refill) : refill());

    const reads = Array.from({ length: 16 }, read);
    await Promise.resolve(); // schedule the leader; origin remains blocked
    const observed = originReads;
    release.resolve();
    assert.deepEqual(await Promise.all(reads), Array(16).fill(7));
    assert.equal(observed, coalescing ? 1 : 16);
    assert.equal(await read(), 7);
    assert.equal(originReads, observed, 'warm read must not create new origin traffic');
  }
});

test('a shared failure reaches all waiters and a later caller can retry', async () => {
  const shared = createSingleFlight();
  const release = gate();
  const failure = new Error('origin deadline');
  let starts = 0;
  const refill = () => {
    starts += 1;
    return release.promise;
  };
  const batch = Promise.allSettled([shared('p:42', refill), shared('p:42', refill)]);
  release.reject(failure);
  assert.deepEqual(await batch, [
    { status: 'rejected', reason: failure },
    { status: 'rejected', reason: failure },
  ]);
  assert.equal(starts, 1);
  assert.equal(await shared('p:42', () => ++starts), 2);
});

test('one caller abandoning a wait does not abort the leader or a follower', async () => {
  const shared = createSingleFlight();
  const stop = new AbortController();
  const release = gate();
  const leader = shared('p:42', () => release.promise, { signal: stop.signal });
  const follower = shared('p:42', () => assert.fail('should share the leader'));
  const reason = new Error('caller deadline');
  stop.abort(reason);
  await assert.rejects(leader, (error) => error === reason);
  await assert.rejects(
    shared('p:other', () => assert.fail('aborted caller started new work'), { signal: stop.signal }),
    (error) => error === reason,
  );
  release.resolve(7);
  assert.equal(await follower, 7);
});

test('different tenant keys are isolated and do not share a pending result', { timeout: 5000 }, async () => {
  const shared = createSingleFlight();
  const release = gate();
  const slow = shared('tenant:A|inventory|42', () => release.promise);
  try {
    assert.equal(await shared('tenant:B|inventory|42', () => 11), 11);
  } finally {
    release.resolve(7);
  }
  assert.equal(await slow, 7);
});

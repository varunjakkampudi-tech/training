import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { decideRetry } from './http-retry-policy.mjs';

const now = Date.UTC(2026, 11, 6, 3, 0, 0);
const decision = (changes = {}) => decideRetry({
  method: 'GET', status: 503, attempt: 1, remainingMs: 10000,
  wallClockMs: now, jitter: 0.5, ...changes,
});
const stop = reason => ({ action: 'stop', reason });

test('a transient response does not make an uncontracted POST replayable', () => {
  for (const changes of [
    { method: 'POST' },
    { method: 'POST', idempotencyKey: 'order-8' },
    { method: 'POST', enforcesIdempotencyKey: true, idempotencyKey: ' ' },
    { method: 'NOT-A-KNOWN-METHOD' },
  ]) assert.deepEqual(decision(changes), stop('request is not safe to replay'));
  assert.deepEqual(decision({
    method: 'POST', idempotencyKey: 'order-8', enforcesIdempotencyKey: true,
  }), { action: 'retry', delayMs: 50 });
});

test('only documented statuses can retry and exhaustion forbids an extra wait', () => {
  for (const status of [200, 400, 401, 412, 500]) {
    assert.deepEqual(decision({ status }), stop('status is outside this retry policy'));
  }
  assert.deepEqual(decision({ attempt: 3 }), stop('attempt budget exhausted'));
  assert.deepEqual(decision({ attempt: 4 }), stop('invalid evidence'));
  assert.deepEqual(decision({ jitter: 1 }), stop('invalid evidence'));
});

test('numeric Retry-After can coexist with jitter and a tighter deadline', () => {
  assert.deepEqual(decision({ status: 429, retryAfter: '3' }), { action: 'retry', delayMs: 3000 });
  assert.deepEqual(decision({ retryAfter: '3', remainingMs: 3099 }),
    stop('not enough time for another attempt'));
  assert.deepEqual(decision({ retryAfter: '3', remainingMs: 3100 }),
    { action: 'retry', delayMs: 3000 });
  assert.deepEqual(decision({ retryAfter: '0' }), { action: 'retry', delayMs: 50 });
  assert.deepEqual(decision({ retryAfter: '9'.repeat(400) }),
    stop('not enough time for another attempt'));
});

test('recognizes HTTP-date without accidentally accepting malformed numbers or dates', () => {
  assert.deepEqual(decision({ retryAfter: new Date(now + 5000).toUTCString() }),
    { action: 'retry', delayMs: 5000 });
  assert.deepEqual(decision({ retryAfter: new Date(now - 1000).toUTCString() }),
    { action: 'retry', delayMs: 50 });
  for (const retryAfter of ['-1', '0.5', 'tomorrow', 'Wed, 31 Feb 2026 10:00:00 GMT',
    'Mon, 06 Dec 2026 03:00:00 GMT', '']) {
    assert.deepEqual(decision({ retryAfter }), stop('cannot interpret Retry-After'));
  }
});

test('reads a real synthetic 503 header over a loopback listener', async () => {
  const server = createServer((_request, response) => {
    response.writeHead(503, { 'Retry-After': '2' }).end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}`, {
      signal: AbortSignal.timeout(2000),
    });
    await response.text();
    assert.deepEqual(
      decision({ status: response.status, retryAfter: response.headers.get('Retry-After') }),
      { action: 'retry', delayMs: 2000 },
    );
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

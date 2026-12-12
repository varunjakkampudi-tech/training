import assert from 'node:assert/strict';
import {test} from 'node:test';

// This fixture supports only two predeclared synthetic tenants for one operation.
// Calls are synchronous in one process; this does not model a distributed store.
function exportQuota(nowMs) {
  const maxRequests = 2;
  const windowMs = 10_000;
  const entries = new Map([['demo-red', null], ['demo-blue', null]]);
  let lastNow = 0;

  return (tenant) => {
    if (!entries.has(tenant)) throw new RangeError('unknown fixture tenant');
    const now = nowMs();
    if (!Number.isSafeInteger(now) || now < lastNow) {
      throw new RangeError('fixture clock must advance monotonically');
    }
    lastNow = now;
    const window = Math.floor(now / windowMs);
    const previous = entries.get(tenant);
    const counter = previous?.window === window ? previous : {window, used: 0};
    if (counter.used >= maxRequests) {
      const remainingMs = windowMs - (now % windowMs);
      return {status: 429, retryAfter: Math.ceil(remainingMs / 1000)};
    }
    counter.used++;
    entries.set(tenant, counter);
    return {status: 200};
  };
}

test('a fixed limit is enforced and rejected requests do not extend the window', () => {
  let now = 100;
  const check = exportQuota(() => now);
  assert.deepEqual(check('demo-red'), {status: 200});
  assert.deepEqual(check('demo-red'), {status: 200});
  assert.deepEqual(check('demo-red'), {status: 429, retryAfter: 10});
  now = 9700;
  assert.deepEqual(check('demo-red'), {status: 429, retryAfter: 1});
  now = 9999;
  assert.deepEqual(check('demo-red'), {status: 429, retryAfter: 1});
  now = 10_000;
  assert.deepEqual(check('demo-red'), {status: 200});
  assert.deepEqual(check('demo-red'), {status: 200});
  assert.deepEqual(check('demo-red'), {status: 429, retryAfter: 10});
});

test('one tenant running out of quota does not spend another tenant’s budget', () => {
  const check = exportQuota(() => 0);
  check('demo-red');
  check('demo-red');
  assert.equal(check('demo-red').status, 429);
  assert.equal(check('demo-blue').status, 200);
  assert.equal(check('demo-blue').status, 200);
  assert.equal(check('demo-blue').status, 429);
  assert.throws(() => check('outside-fixture'), /unknown fixture tenant/u);
});

test('same-window worker availability recovers without refunding time-window quota', () => {
  let now = 10;
  const check = exportQuota(() => now);
  let busy = false;
  function start(tenant) {
    if (busy) return 503; // No queue in this separate one-worker illustration.
    const {status} = check(tenant);
    if (status === 200) busy = true;
    return status;
  }
  assert.equal(start('demo-red'), 200);
  assert.equal(start('demo-blue'), 503);
  busy = false;
  now = 20;
  assert.equal(start('demo-red'), 200);
  busy = false;
  now = 30;
  assert.equal(start('demo-red'), 429);
  assert.equal(start('demo-blue'), 200);
  busy = false;
  assert.equal(start('demo-blue'), 200);
  busy = false;
  assert.equal(start('demo-blue'), 429);
  now = 10_000;
  assert.equal(start('demo-red'), 200);
});

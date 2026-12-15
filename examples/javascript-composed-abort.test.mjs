import assert from 'node:assert/strict';
import test from 'node:test';

function runPreview({ navigation, deadline, start }) {
  const signal = AbortSignal.any([navigation, deadline]);
  signal.throwIfAborted();
  return start(signal);
}

test('the first live cause wins and later cancellation cannot overwrite it', () => {
  const nav = new AbortController();
  const budget = new AbortController();
  const signal = runPreview({ navigation: nav.signal, deadline: budget.signal, start: value => value });
  const reasons = [];
  signal.addEventListener('abort', () => reasons.push(signal.reason));
  budget.abort(new DOMException('Preview budget expired', 'TimeoutError'));
  nav.abort(new DOMException('Route changed', 'AbortError'));
  assert.equal(signal.reason, budget.signal.reason);
  assert.deepEqual(reasons, [budget.signal.reason]);
  assert.throws(() => signal.throwIfAborted(), error => error === budget.signal.reason);
});

test('independent navigation can cancel before the deadline', () => {
  const nav = new AbortController();
  const budget = new AbortController();
  const signal = runPreview({ navigation: nav.signal, deadline: budget.signal, start: value => value });
  nav.abort();
  assert.equal(signal.reason, nav.signal.reason);
  assert.equal(budget.signal.aborted, false);
});

test('already-aborted inputs use list order and skip starting work', () => {
  const budget = AbortSignal.abort(new DOMException('Expired before start', 'TimeoutError'));
  const nav = AbortSignal.abort(new DOMException('Old route', 'AbortError'));
  let calls = 0;
  assert.throws(() => runPreview({
    navigation: nav, deadline: budget, start: () => { calls += 1; },
  }), error => error === nav.reason);
  assert.equal(calls, 0);
});

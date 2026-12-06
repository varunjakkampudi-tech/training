import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bindTypeahead } from './cancelled-typeahead.mjs';

function harness() {
  const input = new EventTarget();
  const pending = new Map();
  const requests = [];
  const updates = [];
  let sequence = 0;
  let removed = 0;
  const remove = input.removeEventListener.bind(input);
  input.removeEventListener = (...args) => { removed += 1; remove(...args); };
  const dispose = bindTypeahead(input, {
    schedule(callback) { const id = ++sequence; pending.set(id, callback); return id; },
    cancelTimer(id) { pending.delete(id); },
    render(update) { updates.push(update); },
    search(query, { signal }) {
      return new Promise((resolve, reject) => requests.push({ query, signal, resolve, reject }));
    },
  });
  return {
    requests, updates, pending, dispose,
    removals: () => removed,
    enter(value) { input.value = value; input.dispatchEvent(new Event('input')); },
    start() {
      const [id, callback] = pending.entries().next().value;
      pending.delete(id);
      return callback();
    },
  };
}

test('rapid input cancels the obsolete debounce before a request starts', async () => {
  const h = harness();
  h.enter('a');
  h.enter('al');
  assert.equal(h.pending.size, 1);
  const settled = h.start();
  assert.deepEqual(h.requests.map(request => request.query), ['al']);
  h.requests[0].resolve(['Alpha']);
  await settled;
  assert.deepEqual(h.updates.at(-1), { state: 'results', query: 'al', items: ['Alpha'] });
  h.dispose();
});

test('abort plus revision guard stops a late success even if its transport ignores abort', async () => {
  const h = harness();
  h.enter('a');
  const old = h.start();
  h.enter('al');
  assert.equal(h.requests[0].signal.aborted, true);
  const latest = h.start();
  h.requests[1].resolve(['Alpha']);
  await latest;
  const visible = h.updates.at(-1);
  const updateCount = h.updates.length;
  h.requests[0].resolve(['Alpha', 'Atlas']);
  await old;
  assert.equal(h.updates.length, updateCount);
  assert.equal(h.updates.at(-1), visible);
  h.dispose();
});

test('blank input invalidates old errors; a current error still renders', async () => {
  const h = harness();
  h.enter('old');
  const old = h.start();
  h.enter('  ');
  h.requests[0].reject(new Error('old failed'));
  await old;
  assert.deepEqual(h.updates.at(-1), { state: 'idle' });
  h.enter('new');
  const latest = h.start();
  h.requests[1].reject(new Error('new failed'));
  await latest;
  assert.deepEqual(h.updates.at(-1), { state: 'error', query: 'new' });
  h.dispose();
});

test('disposal removes the listener and timers, aborts in-flight requests, and blocks later paints', async () => {
  const queued = harness();
  queued.enter('queued');
  queued.dispose();
  queued.dispose();
  queued.enter('ignored');
  assert.equal(queued.removals(), 1);
  assert.equal(queued.pending.size, 0);
  assert.equal(queued.requests.length, 0);
  assert.equal(queued.updates.length, 1);

  const inFlight = harness();
  inFlight.enter('active');
  const settled = inFlight.start();
  inFlight.dispose();
  assert.equal(inFlight.requests[0].signal.aborted, true);
  inFlight.requests[0].resolve(['ignored']);
  await settled;
  assert.equal(inFlight.updates.length, 1);
});

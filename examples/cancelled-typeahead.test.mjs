// Keep the standalone display-text exercise in the hosted input-handling checks.
import './grapheme-preview.test.mjs';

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
    send(type,value,isComposing=false) {
      if (value !== undefined) input.value=value;
      const event=new Event(type);
      Object.defineProperty(event,'isComposing',{value:isComposing});
      input.dispatchEvent(event);
    },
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
  assert.equal(queued.removals(), 4);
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

test('composition invalidates an in-flight request, suppresses fragments, and coalesces a committed input',async () => {
  const h = harness();
  h.enter('old');
  const old = h.start();
  h.send('compositionstart');
  assert.equal(h.requests[0].signal.aborted,true);
  h.send('input','partial',true);
  h.send('input','final',false); // Some sequences deliver the final input before compositionend.
  assert.equal(h.pending.size,0);
  h.requests[0].resolve(['stale despite abort']);
  await old;
  assert.deepEqual(h.updates.at(-1),{state:'idle'});
  h.send('compositionend','final');
  const committed = h.start(); // Follow-up input arrives after the request actually started.
  h.send('input','final',false);
  assert.equal(h.pending.size,0);
  assert.equal(h.requests[1].signal.aborted,false);
  h.requests[1].resolve(['final response']);
  await committed;
  assert.deepEqual(h.requests.map(request=>request.query),['old','final']);
  assert.deepEqual(h.updates.at(-1),{state:'results',query:'final',items:['final response']});
  h.dispose();
});

test('a canceled composition cannot send a delayed commit after blur or teardown',async () => {
  const h = harness();
  h.send('compositionstart');
  h.send('input','partial',true);
  h.send('blur');
  h.send('compositionend','late');
  assert.equal(h.pending.size,0);
  h.enter('ordinary');
  const ordinary=h.start();
  h.requests[0].resolve(['normal']);
  await ordinary;
  assert.equal(h.requests[0].query,'ordinary');
  h.send('compositionstart');
  h.dispose();
  h.send('compositionend','ignored');
  h.enter('ignored');
  assert.equal(h.removals(),4);
  assert.equal(h.pending.size,0);
});

test('ordinary blur cancels both queued and in-flight search work',async ()=>{
  const queued=harness();
  queued.enter('queued');
  queued.send('blur');
  assert.equal(queued.pending.size,0);
  queued.dispose();
  const running=harness();
  running.enter('active');
  const completion=running.start();
  running.send('blur');
  assert.equal(running.requests[0].signal.aborted,true);
  running.requests[0].resolve(['stale']);
  await completion;
  assert.equal(running.updates.length,1);
  running.dispose();
});

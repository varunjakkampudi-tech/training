import assert from 'node:assert/strict';
import test from 'node:test';

// Fixture-only token lookup. A real driver receives the complete opaque BSON _id.
const events = Object.freeze([
  { _id: 'opaque-A', order: 'order-1', cents: 1500 },
  { _id: 'opaque-B', order: 'order-2', cents: 2500 },
]);

function replayAfter(token) {
  if (token === null) return events;
  const index = events.findIndex(event => event._id === token);
  if (index === -1) throw new Error('Fixture history unavailable');
  return events.slice(index + 1);
}

function consume(store, { afterApply = () => {} } = {}) {
  for (const event of replayAfter(store.checkpoint)) {
    // Model one atomic projection write keyed by event identity.
    if (!store.projection.has(event._id)) {
      store.projection.set(event._id, event.cents);
    }
    afterApply(event); // Inject the failure after apply but before checkpoint.
    store.checkpoint = event._id;
  }
}

test('restart replays a previously applied event without another effect', () => {
  // This object survives consumer restart only inside this fixture.
  const store = { checkpoint: null, projection: new Map() };
  const stopped = new Error('simulated stop');
  assert.throws(() => consume(store, {
    afterApply(event) { if (event.order === 'order-2') throw stopped; },
  }), error => error === stopped);
  assert.equal(store.checkpoint, 'opaque-A');
  assert.deepEqual([...replayAfter(store.checkpoint)].map(event => event.order), ['order-2']);

  consume(store);
  assert.equal(store.checkpoint, 'opaque-B');
  assert.equal(store.projection.size, 2);
  assert.equal([...store.projection.values()].reduce((sum, amount) => sum + amount, 0), 4000);
});

test('an unknown checkpoint is not treated as an empty successful replay', () => {
  const store = { checkpoint: 'opaque-missing', projection: new Map() };
  assert.throws(() => consume(store), /Fixture history unavailable/);
  assert.equal(store.checkpoint, 'opaque-missing');
  assert.equal(store.projection.size, 0);
});

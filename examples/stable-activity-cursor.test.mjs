import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { createFeedFixture } from './stable-activity-cursor.mjs';

const initial = [
  { id: 2, timestamp: 20, status: 'open' },
  { id: 10, timestamp: 20, status: 'open' },
  { id: 11, timestamp: 30, status: 'open' },
  { id: 5, timestamp: 20, status: 'open' },
  { id: 7, timestamp: 10, status: 'closed' },
  { id: 8, timestamp: 10, status: 'open' },
];

async function fixture(t) {
  const { server, publish } = createFeedFixture();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    const closed = once(server, 'close');
    server.close();
    await closed;
  });
  async function get(options = {}) {
    const params = new URLSearchParams(options);
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/activity?' + params, {
      signal: AbortSignal.timeout(5000),
    });
    return { status: response.status, ...await response.json() };
  }
  publish(initial);
  return { get, publish };
}

test('strict keysets cover tied timestamps in descending id order with changing limits', async t => {
  const { get } = await fixture(t);
  const first = await get({ filter: 'open', limit: '2' });
  const second = await get({ filter: 'open', limit: '1', cursor: first.nextCursor });
  const final = await get({ filter: 'open', limit: '2', cursor: second.nextCursor });
  assert.deepEqual([first.status, second.status, final.status], [200, 200, 200]);
  assert.deepEqual(first.items.map(row => row.id), [11, 10]);
  assert.deepEqual(second.items.map(row => row.id), [5]);
  assert.deepEqual(final.items.map(row => row.id), [2, 8]);
  assert.equal(final.nextCursor, null);
  assert.deepEqual(await get({ filter: 'open', limit: '1', cursor: first.nextCursor }), second);
});

test('retained traversal is unchanged by insert, update, caller mutation, and delete', async t => {
  const { get, publish } = await fixture(t);
  const first = await get({ filter: 'open' });
  const changed = [
    { id: 14, timestamp: 40, status: 'open' },
    { id: 5, timestamp: 50, status: 'closed' },
  ];
  publish(changed);
  changed[0].status = 'closed';
  const second = await get({ filter: 'open', limit: '5', cursor: first.nextCursor });
  assert.equal(second.status, 200);
  assert.deepEqual(second.items, [initial[3], initial[0], initial[5]]);
  assert.equal(second.nextCursor, null);
  const restart = await get({ filter: 'open' });
  assert.equal(restart.status, 200);
  assert.deepEqual(restart.items, [{ id: 14, timestamp: 40, status: 'open' }]);
});

test('a retained cursor cannot cross filters, survive tampering, or accept ambiguous parameters', async t => {
  const { get } = await fixture(t);
  const first = await get({ filter: 'open' });
  assert.deepEqual(await get({ filter: 'closed', cursor: first.nextCursor }),
    { status: 400, error: 'cursor_filter_mismatch' });
  const tampered = (first.nextCursor[0] === 'A' ? 'B' : 'A') + first.nextCursor.slice(1);
  for (const cursor of ['', '.', tampered, 'x'.repeat(300)]) {
    assert.deepEqual(await get({ filter: 'open', cursor }), { status: 400, error: 'invalid_cursor' });
  }
  for (const params of [{ limit: '05' }, { limit: '0' }, { limit: '6' }, { filter: 'different' },
    [['limit', '1'], ['limit', '2']]]) {
    assert.deepEqual(await get(params), { status: 400, error: 'invalid_request' });
  }
});

test('snapshot eviction requires restart, and the replacement result can be empty', async t => {
  const { get, publish } = await fixture(t);
  const first = await get({ filter: 'open' });
  publish(initial.slice(0, 2));
  publish(initial.filter(row => row.status === 'closed'));
  assert.deepEqual(await get({ filter: 'open', cursor: first.nextCursor }),
    { status: 410, error: 'snapshot_expired', restart: true });
  assert.deepEqual(await get({ filter: 'open' }), { status: 200, items: [], nextCursor: null });
  assert.deepEqual(await get({ filter: 'closed' }), { status: 200, items: [initial[4]], nextCursor: null });
});

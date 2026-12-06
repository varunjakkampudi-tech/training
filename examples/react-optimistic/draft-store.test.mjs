import assert from 'node:assert/strict';
import test from 'node:test';
import { makeDraftStore } from './draft-store.mjs';

function fixture() {
  const data = new Map();
  const storage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  };
  return { data, storage, drafts: makeDraftStore(() => storage) };
}

const refund = { id: 'refund', revision: 1 };
const address = { id: 'address', revision: 1 };

test('draft bodies restore across a new adapter and never cross ticket IDs', () => {
  const { drafts, storage } = fixture();
  assert.deepEqual(drafts.read(refund), { state: 'empty' });
  assert.equal(drafts.write(refund, 'Refund draft'), true);
  assert.equal(drafts.write(address, ''), true);
  const resumed = makeDraftStore(() => storage);
  assert.deepEqual(resumed.read(refund), { state: 'restored', revision: 1, text: 'Refund draft' });
  assert.deepEqual(resumed.read(address), { state: 'restored', revision: 1, text: '' });
  assert.equal(resumed.remove(refund.id), true);
  assert.equal(resumed.read(refund).state, 'empty');
  assert.equal(resumed.read(address).state, 'restored');
});

test('older drafts are not treated as current or changed on read', () => {
  const { drafts, data } = fixture();
  drafts.write(refund, 'Old work');
  const before = [...data];
  assert.deepEqual(drafts.read({ ...refund, revision: 2 }), {
    state: 'stale', text: 'Old work', revision: 1,
  });
  assert.deepEqual([...data], before);
});

test('non-JSON, unknown version, wrong record ID and malformed text fail closed', () => {
  const { drafts, data } = fixture();
  const key = 'training:ticket-draft:v1:refund';
  const valid = { version: 1, id: 'refund', revision: 1, text: 'Valid' };
  for (const raw of ['{', JSON.stringify({ ...valid, version: 2 }),
    JSON.stringify({ ...valid, id: 'address' }),
    JSON.stringify({ ...valid, text: 42 })]) {
    data.set(key, raw);
    assert.deepEqual(drafts.read(refund), { state: 'damaged' });
    assert.equal(data.get(key), raw);
  }
});

test('storage access and quota failures are not reported as a successful save', () => {
  const denied = makeDraftStore(() => { throw new DOMException('Denied', 'SecurityError'); });
  assert.deepEqual(denied.read(refund), { state: 'unavailable' });
  assert.equal(denied.write(refund, 'never stored'), false);
  assert.equal(denied.remove(refund.id), false);
  const { drafts, storage } = fixture();
  assert.equal(drafts.write(refund, 'previous'), true);
  storage.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); };
  assert.equal(drafts.write(refund, 'new edit'), false);
  assert.equal(drafts.read(refund).text, 'previous');
});

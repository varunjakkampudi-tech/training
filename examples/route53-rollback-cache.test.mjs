import assert from 'node:assert/strict';
import { test } from 'node:test';

function resolver(readRecord) {
  let cached;
  return (now) => {
    if (!cached || now >= cached.expiresAt) {
      const { endpoint, ttl } = readRecord();
      cached = { endpoint, expiresAt: now + ttl };
    }
    return cached.endpoint;
  };
}

test('rollback changes cold answers without invalidating a warm release answer', () => {
  let record = { endpoint: 'release', ttl: 300 };
  const read = () => record;
  const warm = resolver(read);
  assert.equal(warm(0), 'release');

  record = { endpoint: 'stable', ttl: 30 };
  assert.equal(resolver(read)(20), 'stable');
  assert.equal(warm(299), 'release');
  assert.equal(warm(300), 'stable');
});

test('lowering TTL does not shorten an answer already cached under the old TTL', () => {
  let record = { endpoint: 'stable', ttl: 300 };
  const warm = resolver(() => record);
  assert.equal(warm(0), 'stable');

  record = { endpoint: 'stable', ttl: 30 };
  assert.equal(warm(299), 'stable');
  record = { endpoint: 'release', ttl: 30 };
  assert.equal(warm(300), 'release');

  record = { endpoint: 'stable', ttl: 30 };
  assert.equal(warm(329), 'release');
  assert.equal(warm(330), 'stable');
});

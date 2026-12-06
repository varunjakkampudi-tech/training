import assert from 'node:assert/strict';
import test from 'node:test';
import { startConditionalDocument } from './http-conditional-document.mjs';

async function fixture(t) {
  const { url, close } = await startConditionalDocument();
  t.after(close);
  const read = (tag) => fetch(url, {
    headers: tag ? { 'If-None-Match': tag } : {},
    signal: AbortSignal.timeout(3000),
  });
  const write = (title, tag) => fetch(url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...(tag ? { 'If-Match': tag } : {}) },
    body: JSON.stringify({ title }),
    signal: AbortSignal.timeout(3000),
  });
  return { read, write };
}

test('fresh and stale cache validators yield correct status, body and revision', async (t) => {
  const { read, write } = await fixture(t);
  const first = await read();
  assert.equal(first.status, 200);
  const revision = first.headers.get('etag');
  assert.equal(revision, '"v1"');
  assert.equal(first.headers.get('cache-control'), 'private, no-cache');
  assert.equal((await first.json()).title, 'Initial draft');
  for (const condition of [revision, 'W/' + revision]) {
    const cached = await read(condition);
    assert.equal(cached.status, 304);
    assert.equal(cached.headers.get('etag'), revision);
    assert.equal(await cached.text(), '');
  }
  const changed = await write('Updated draft', revision);
  assert.equal(changed.status, 200);
  assert.equal(changed.headers.get('etag'), '"v2"');
  await changed.json();
  const old = await read(revision);
  assert.equal(old.status, 200);
  assert.equal(old.headers.get('etag'), '"v2"');
  assert.equal((await old.json()).title, 'Updated draft');
});

test('missing, weak, unsupported and invalid input cannot consume the revision', async (t) => {
  const { read, write } = await fixture(t);
  for (const [title, condition, status] of [
    ['Without token', undefined, 428],
    ['Weak token', 'W/"v1"', 412],
    ['Unsupported wildcard', '*', 400],
    ['  ', '"v1"', 422],
  ]) {
    const rejected = await write(title, condition);
    assert.equal(rejected.status, status);
    const current = await read();
    assert.equal(current.headers.get('etag'), '"v1"');
    await current.json();
    await rejected.json();
  }
});

test('two writers at one revision produce exactly one successful update', async (t) => {
  const { read, write } = await fixture(t);
  const first = await read();
  const revision = first.headers.get('etag');
  await first.json();
  const updates = await Promise.all([write('Writer A', revision), write('Writer B', revision)]);
  assert.deepEqual(updates.map((result) => result.status).sort(), [200, 412]);
  const winning = await updates.find((result) => result.status === 200).json();
  const stale = updates.find((result) => result.status === 412);
  assert.equal(stale.headers.get('etag'), '"v2"');
  await stale.json();
  const current = await read();
  assert.equal(current.headers.get('etag'), '"v2"');
  assert.deepEqual(await current.json(), winning);
});

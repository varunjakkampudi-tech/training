import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import { createNoteEndpoint } from './versioned-note.mjs';

async function fixture(t) {
  const server = createServer(createNoteEndpoint());
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = 'http://127.0.0.1:' + server.address().port;
  async function put(tag, text) {
    const headers = { 'Content-Type': 'application/json' };
    if (tag !== null) headers['If-Match'] = tag;
    return fetch(url, { method: 'PUT', headers, body: JSON.stringify({ text }) });
  }
  return { url, put };
}

test('one writer wins for the same version; the other receives canonical state', async (t) => {
  const { url, put } = await fixture(t);
  const initial = await fetch(url);
  const tag = initial.headers.get('etag');
  assert.equal(tag, '"note-1"');
  assert.equal((await initial.json()).revision, 1);
  const responses = await Promise.all([put(tag, 'First editor'), put(tag, 'Second editor')]);
  assert.deepEqual(responses.map(response => response.status).sort(), [200, 412]);
  const notes = await Promise.all(responses.map(response => response.json()));
  assert.deepEqual(notes[0], notes[1]);
  assert.equal(notes[0].revision, 2);
  assert.ok(['First editor', 'Second editor'].includes(notes[0].text));
  for (const response of responses) assert.equal(response.headers.get('etag'), '"note-2"');
  const reviewed = await put('"note-2"', 'Reviewed revision 2 before editing');
  assert.equal(reviewed.status, 200);
  assert.equal((await reviewed.json()).revision, 3);
});

test('missing, malformed, unsupported and oversized edits do not advance revision', async (t) => {
  const { url, put } = await fixture(t);
  const send = (body, type = 'application/json') => fetch(url, {
    method: 'PUT', headers: { 'Content-Type': type, 'If-Match': '"note-1"' }, body,
  });
  const cases = [await put(null, 'Missing condition'), await put('"note-1"', 12),
    await send('{'), await send('{}', 'text/plain'),
    await send(JSON.stringify({ text: 'a'.repeat(12000) }))];
  assert.deepEqual(cases.map(response => response.status), [428, 400, 400, 415, 413]);
  await Promise.all(cases.map(response => response.json()));
  const current = await fetch(url);
  assert.equal(current.headers.get('etag'), '"note-1"');
  assert.deepEqual(await current.json(), { text: 'Waiting for receipt.', revision: 1 });
});

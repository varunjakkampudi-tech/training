import assert from 'node:assert/strict';
import {after, before, test} from 'node:test';
import {get} from 'node:http';
import {createStreamingSsrServer} from './streaming-ssr.mjs';

let server;
let origin;

before(async () => {
  server = createStreamingSsrServer({autoResolveMs: 10_000});
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  origin = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server?.closeAllConnections();
  if (server?.listening) await new Promise(resolve => server.close(resolve));
});

test('stream SSR sends shell and Suspense fallback before the held boundary, then streams it after release', {timeout: 10_000}, async () => {
  const responsePromise = new Promise((resolve, reject) => {
    const request = get(`${origin}/?id=stream-test&hold=1`, response => {
      response.once('data', firstChunk => resolve({response, firstChunk: firstChunk.toString()}));
    });
    request.once('error', reject);
  });
  const {response, firstChunk} = await responsePromise;
  assert.equal(response.statusCode, 200);
  assert.match(response.headers['content-type'], /text\/html/u);
  assert.match(firstChunk, /The server-rendered shell is ready/u);
  assert.match(firstChunk, /Waiting for the server review/u);
  assert.doesNotMatch(firstChunk, /The review arrived/u);

  const released = await fetch(`${origin}/__release?id=stream-test`, {method: 'POST'});
  assert.equal(released.status, 202);
  let html = firstChunk;
  for await (const chunk of response) html += chunk.toString();

  assert.match(html, /id="review-result"/u);
  assert.match(html, /The review arrived in a later server-rendered chunk\./u);
  assert.match(html, /\$RC\(/u);
});

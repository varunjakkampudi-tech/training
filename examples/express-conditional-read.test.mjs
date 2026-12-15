import assert from 'node:assert/strict';
import { get } from 'node:http';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const installed = process.env.TRAINING_EXPRESS || 'express';
const express = require(installed);
assert.equal(require(installed + '/package.json').version, '5.2.1');

function exchange(url, headers = {}) {
  return new Promise((resolve, reject) => {
    get(url, { headers }, response => {
      response.setEncoding('utf8');
      let body = '';
      response.on('data', chunk => { body += chunk; });
      response.on('error', reject);
      response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body }));
    }).on('error', reject);
  });
}

test('public JSON returns 304 only while its ETag still matches', async () => {
  const app = express();
  let count = 4;
  app.get('/public-inventory', (_request, response) => {
    response.set('Cache-Control', 'public, max-age=0, must-revalidate');
    response.json({ count });
  });
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const url = 'http://127.0.0.1:' + server.address().port + '/public-inventory';
    const first = await exchange(url);
    assert.equal(first.status, 200);
    const initialTag = first.headers.etag;
    assert.ok(initialTag);
    assert.match(first.headers['cache-control'], /must-revalidate/);
    assert.deepEqual(JSON.parse(first.body), { count: 4 });
    const headers = { 'If-None-Match': initialTag };
    const second = await exchange(url, headers);
    assert.equal(second.status, 304);
    assert.equal(second.headers.etag, initialTag);
    assert.equal(second.body, '');
    count = 3;
    const third = await exchange(url, headers);
    assert.equal(third.status, 200);
    assert.ok(third.headers.etag);
    assert.notEqual(third.headers.etag, initialTag);
    assert.deepEqual(JSON.parse(third.body), { count: 3 });
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

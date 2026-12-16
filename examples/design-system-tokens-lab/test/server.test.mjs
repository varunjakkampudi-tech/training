import assert from 'node:assert/strict';
import test from 'node:test';
import { startLabServer } from '../server.mjs';

test('local server exposes the runnable page and token fixture on loopback', async t => {
  const { server, origin } = await startLabServer(0);
  t.after(() => new Promise(resolve => server.close(resolve)));
  const page = await fetch(origin + '/');
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  assert.match(await page.text(), /Design token release bench/);
  const tokens = await fetch(origin + '/tokens.json');
  assert.equal(tokens.status, 200);
  assert.match(tokens.headers.get('cache-control'), /no-store/);
  assert.match(await tokens.text(), /"primitive"/);
  assert.equal((await fetch(origin + '/%2e%2e%2fREADME.md')).status, 403);
});

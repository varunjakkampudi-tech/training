import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, get } from 'node:http';
import { test } from 'node:test';

const builds = { A: '/assets/export.a17.js', B: '/assets/export.b24.js' };

async function startFixture(t) {
  let active = 'A';
  const assets = new Set([builds.A]);
  const server = createServer((req, res) => {
    if (req.url === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': 'no-cache' });
      res.end(`<!doctype html><main data-export-chunk="${builds[active]}"></main>`);
    } else if (assets.has(req.url)) {
      res.writeHead(200, {
        'Content-Type': 'text/javascript', 'Cache-Control': 'public, max-age=31536000, immutable',
      });
      res.end('export const ready = true;');
    } else {
      res.writeHead(404, { 'Cache-Control': 'no-store' }).end('Missing release asset');
    }
  });
  server.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve, reject) => {
    server.close((err) => err ? reject(err) : resolve());
  }));
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    release({ retainOld }) {
      assets.add(builds.B);
      active = 'B';
      if (!retainOld) assets.delete(builds.A);
    },
    request(path) {
      return new Promise((resolve, reject) => {
        const req = get(new URL(path, base), { agent: false }, (res) => {
          res.setEncoding('utf8');
          let body = '';
          res.on('data', (chunk) => { body += chunk; });
          res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
          res.on('error', reject);
        });
        req.setTimeout(3000, () => req.destroy(new Error('Fixture request timed out')));
        req.on('error', reject);
      });
    },
  };
}

async function openShell(fixture, expectedAsset) {
  const response = await fixture.request('/');
  assert.equal(response.status, 200);
  assert.equal(response.headers['cache-control'], 'no-cache');
  const asset = response.body.match(/data-export-chunk="([^"]+)"/)?.[1];
  assert.equal(asset, expectedAsset);
  return asset;
}

test('overlapping retention keeps both pre-release and fresh clients working', async (t) => {
  const fixture = await startFixture(t);
  const oldOpenTab = await openShell(fixture, builds.A);
  fixture.release({ retainOld: true });
  const newTab = await openShell(fixture, builds.B);
  for (const reference of [oldOpenTab, newTab]) {
    const response = await fixture.request(reference);
    assert.equal(response.status, 200);
    assert.equal(response.headers['content-type'], 'text/javascript');
    assert.equal(response.headers['cache-control'], 'public, max-age=31536000, immutable');
    assert.equal(response.body, 'export const ready = true;');
  }
});

test('eager eviction breaks the prior client even when fresh HTML succeeds', async (t) => {
  const fixture = await startFixture(t);
  const oldOpenTab = await openShell(fixture, builds.A);
  fixture.release({ retainOld: false });
  const newTab = await openShell(fixture, builds.B);
  assert.equal((await fixture.request(newTab)).status, 200);
  const stale = await fixture.request(oldOpenTab);
  assert.equal(stale.status, 404);
  assert.equal(stale.headers['cache-control'], 'no-store');
});

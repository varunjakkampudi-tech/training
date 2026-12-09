import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const playwright = process.env.TRAINING_PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.TRAINING_PLAYWRIGHT_MODULE)
  : new URL('./mui-settings/node_modules/playwright-core/index.mjs', import.meta.url);
const { chromium } = await import(playwright.href);
const source = await readFile(new URL('./web-offline-shell-sw.js', import.meta.url), 'utf8');
const palette = { v1: 'rgb(25, 64, 108)', v2: 'rgb(47, 93, 52)', broken: 'rgb(10, 10, 10)' };

async function loopback() {
  let release = 'v1';
  let privateReads = 0;
  let writes = 0;
  const server = createServer((request, response) => {
    function send(status, type, body, headers = {}) {
      response.writeHead(status, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
      response.end(body);
    }
    const path = request.url;
    const html = version => '<!doctype html><html lang=en><meta charset=utf-8><title>Offline shell</title>' +
      '<link rel=stylesheet href="/offline/assets/' + version + '/main.css">' +
      '<h1 data-release="' + version + '">Warehouse shell ' + version + '</h1>';
    if (request.method === 'POST' && path === '/offline/records') {
      writes++;
      return send(201, 'application/json', '{"created":true}');
    }
    if (request.method !== 'GET') return send(405, 'text/plain', 'Unsupported', { Allow: 'GET, POST' });
    if (path === '/') return send(200, 'text/html', '<title>Only for test coordination</title><h1>Outside service-worker scope</h1>');
    if (path === '/offline/') return send(200, 'text/html', html(release));
    if (path === '/offline/sw.js') return send(200, 'text/javascript', source.replace('__FIXTURE_RELEASE__', release));
    if (path === '/offline/private') {
      privateReads++;
      return send(200, 'application/json', '{"token":"fictional-private-content"}');
    }
    const asset = /^\/offline\/assets\/(v[12]|broken)\/(shell\.html|main\.css)$/.exec(path);
    if (!asset) return send(404, 'text/plain', 'Not found');
    const [, version, name] = asset;
    const headers = { 'X-Offline-Release': version };
    if (name === 'shell.html') return send(200, 'text/html', html(version), headers);
    if (version === 'broken') return send(503, 'text/plain', 'Incomplete deployment', headers);
    return send(200, 'text/css', 'h1 { color: ' + palette[version] + '; }', headers);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    url: 'http://127.0.0.1:' + server.address().port,
    switchTo(version) { release = version; },
    counts: () => ({ privateReads, writes }),
    close: () => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())),
  };
}

async function control(outsider, action) {
  return outsider.evaluate(async command => {
    const registration = await navigator.serviceWorker.getRegistration('/offline/');
    if (command === 'update') {
      const listeners = new AbortController();
      let timeout;
      const observed = new Promise((resolve, reject) => {
        timeout = setTimeout(() => reject(new Error('expected a changed worker to finish installation')), 6000);
        registration.addEventListener('updatefound', () => {
          const candidate = registration.installing;
          if (!candidate) return reject(new Error('no installing worker'));
          const check = () => {
            if (['installed', 'redundant'].includes(candidate.state)) resolve(candidate.state);
          };
          candidate.addEventListener('statechange', check, { signal: listeners.signal });
          check();
        }, { once: true, signal: listeners.signal });
      });
      try {
        const [, state] = await Promise.all([registration.update(), observed]);
        return state;
      } finally {
        clearTimeout(timeout);
        listeners.abort();
      }
    }
    const worker = registration?.[command];
    if (!worker) return null;
    const channel = new MessageChannel();
    const result = new Promise(resolve => { channel.port1.onmessage = event => resolve(event.data); });
    worker.postMessage('identify-release', [channel.port2]);
    try { return await result; } finally { channel.port1.close(); }
  }, action);
}

async function visible(page, release) {
  const heading = page.getByRole('heading', { name: 'Warehouse shell ' + release });
  await heading.waitFor();
  assert.equal(await heading.evaluate(el => getComputedStyle(el).color), palette[release],
    'same release CSS must apply to the shell');
}
async function keys(outsider) {
  return outsider.evaluate(async () => (await caches.keys()).sort());
}
async function contents(outsider, name) {
  return outsider.evaluate(async title => (await (await caches.open(title)).keys())
    .map(request => new URL(request.url).pathname).sort(), name);
}

test('real Chrome: failed install, two-tab waiting, same-version offline, scoped cleanup and bypass',
  { timeout: 65_000 }, async t => {
    const lab = await loopback();
    let browser;
    try {
      browser = await chromium.launch({
        chromiumSandbox: true,
        ...(process.env.TRAINING_CHROMIUM ? { executablePath: process.env.TRAINING_CHROMIUM } : { channel: 'chrome' }),
      });
      const context = await browser.newContext({ serviceWorkers: 'allow' });
      await context.route(/^https?:/u, route => route.request().url().startsWith(lab.url + '/')
        ? route.continue() : route.abort());
      const outsider = await context.newPage();
      await outsider.goto(lab.url + '/');
      assert.equal(await outsider.evaluate(() => !!navigator.serviceWorker.controller), false);
      await outsider.evaluate(async () => {
        const cache = await caches.open('unrelated-demo-data');
        await cache.put('/separate-feature', new Response('unrelated'));
      });
      const first = await context.newPage();
      await first.goto(lab.url + '/offline/');
      await first.evaluate(async () => {
        await navigator.serviceWorker.register('/offline/sw.js', { scope: '/offline/', updateViaCache: 'none' });
        await navigator.serviceWorker.ready;
      });
      await first.waitForFunction(() => !!navigator.serviceWorker.controller);
      await first.reload();
      const second = await context.newPage();
      await second.goto(lab.url + '/offline/');
      await visible(first, 'v1');
      await visible(second, 'v1');
      assert.equal(await control(outsider, 'active'), 'v1');

      assert.deepEqual(await first.evaluate(async () => {
        const privateResponse = await fetch('/offline/private', { cache: 'no-store' });
        const write = await fetch('/offline/records', { method: 'POST', body: 'fictional' });
        return [privateResponse.status, (await privateResponse.json()).token, write.status];
      }), [200, 'fictional-private-content', 201]);
      assert.deepEqual(lab.counts(), { privateReads: 1, writes: 1 });
      assert.deepEqual(await contents(outsider, 'training-web-offline-shell-v1'),
        ['/offline/assets/v1/main.css', '/offline/assets/v1/shell.html']);

      lab.switchTo('broken');
      assert.equal(await control(outsider, 'update'), 'redundant');
      assert.equal(await control(outsider, 'active'), 'v1');
      assert.deepEqual(await keys(outsider), ['training-web-offline-shell-v1', 'unrelated-demo-data']);
      lab.switchTo('v2');
      assert.equal(await control(outsider, 'update'), 'installed');
      assert.equal(await control(outsider, 'waiting'), 'v2');
      assert.equal(await control(outsider, 'active'), 'v1');
      assert.deepEqual(await keys(outsider), [
        'training-web-offline-shell-v1', 'training-web-offline-shell-v2', 'unrelated-demo-data',
      ]);

      await context.setOffline(true);
      await first.reload();
      await visible(first, 'v1');
      assert.deepEqual(await first.evaluate(async () => {
        const results = await Promise.allSettled([
          fetch('/offline/private', { cache: 'no-store' }),
          fetch('/offline/records', { method: 'POST', body: 'offline attempt' }),
        ]);
        return results.map(result => result.status);
      }), ['rejected', 'rejected']);
      assert.deepEqual(lab.counts(), { privateReads: 1, writes: 1 });
      await first.close();
      assert.equal(await control(outsider, 'waiting'), 'v2');
      assert.equal(await control(outsider, 'active'), 'v1');
      await visible(second, 'v1');
      await second.close();
      let activated = false;
      const deadline = performance.now() + 6000;
      while (!activated && performance.now() < deadline) {
        activated = await outsider.evaluate(async () => {
          const record = await navigator.serviceWorker.getRegistration('/offline/');
          return record?.active?.state === 'activated' && !record.waiting &&
            !(await caches.keys()).includes('training-web-offline-shell-v1');
        });
        if (!activated) await sleep(25);
      }
      assert.ok(activated, 'v2 activation did not retire the old release cache');
      assert.equal(await control(outsider, 'active'), 'v2');
      assert.deepEqual(await keys(outsider), ['training-web-offline-shell-v2', 'unrelated-demo-data']);
      assert.deepEqual(await contents(outsider, 'training-web-offline-shell-v2'),
        ['/offline/assets/v2/main.css', '/offline/assets/v2/shell.html']);
      assert.equal(await outsider.evaluate(async () =>
        (await (await caches.open('unrelated-demo-data')).match('/separate-feature')).text()), 'unrelated');

      const third = await context.newPage();
      await third.goto(lab.url + '/offline/');
      await visible(third, 'v2');
      assert.deepEqual(await lab.counts(), { privateReads: 1, writes: 1 });
      const old = await third.evaluate(async () =>
        Promise.allSettled([fetch('/offline/assets/v1/main.css'), fetch('/offline/?personal=fictional')]));
      assert.deepEqual(old.map(result => result.status), ['rejected', 'rejected']);
      await assert.rejects(third.goto(lab.url + '/offline/?personal=fictional'),
        /net::ERR_INTERNET_DISCONNECTED/u);
      // A cache miss must not silently use a hit in another origin cache.
      await outsider.evaluate(async () => {
        const other = await caches.open('unrelated-demo-data');
        await other.put('/offline/assets/v2/shell.html',
          new Response('<h1>unrelated cache hit</h1>', { headers: { 'Content-Type': 'text/html' } }));
        await caches.delete('training-web-offline-shell-v2');
      });
      const missing = await third.goto(lab.url + '/offline/');
      assert.equal(missing.status(), 503, 'cache miss must not use another cache');
      assert.equal(await third.locator('body').innerText(), 'Release asset is unavailable');
      assert.deepEqual(await keys(outsider), ['unrelated-demo-data'], 'a miss must not recreate the release cache');
      await context.close();
      t.diagnostic('Chrome ' + browser.version() + ': failed release preserved v1, v2 waited for two tabs, offline CSS matched active shell, unrelated data survived.');
    } finally {
      await browser?.close();
      await lab.close();
    }
  });

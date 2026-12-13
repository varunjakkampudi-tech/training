import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {createElement} from 'react';
import {renderToString} from 'react-dom/server';
import {chromium} from '../mui-settings/node_modules/playwright-core/index.mjs';
import {Inventory, makeStore} from './external-store.mjs';

test('snapshot identity changes only for a real store update', () => {
  const store = makeStore(3);
  const first = store.getSnapshot();
  let notifications = 0;
  const unsubscribe = store.subscribe(() => { notifications += 1; });
  store.setCount(3);
  assert.equal(store.getSnapshot(), first);
  assert.equal(notifications, 0);
  store.setCount(4);
  assert.notEqual(store.getSnapshot(), first);
  assert.equal(first.count, 3);
  assert.equal(store.getSnapshot().count, 4);
  assert.equal(notifications, 1);
  unsubscribe();
  store.setCount(5);
  assert.equal(notifications, 1);
});

test('hydrate from the exported snapshot, then reconcile the newer client store', {timeout: 30_000}, async () => {
  const bundle = await build({
    stdin: {
      contents: `import {createElement} from 'react';
        import {hydrateRoot} from 'react-dom/client';
        import {Inventory, makeStore} from './external-store.mjs';
        const target = document.getElementById('inventory');
        const initial = Object.freeze({count: Number(target.dataset.initialCount)});
        const store = makeStore(4);
        window.evidence = {node: target.querySelector('p'), commits: [], recoveries: []};
        const getServerSnapshot = target.dataset.variant === 'wrong-snapshot'
          ? store.getSnapshot : () => initial;
        const recordCommit = count => window.evidence.commits.push(count);
        const root = hydrateRoot(target, createElement(Inventory, {store, getServerSnapshot, recordCommit}), {
          onRecoverableError(error) { window.evidence.recoveries.push(error.message); },
        });
        document.getElementById('remove-inventory').onclick = () => {
          root.unmount();
          window.evidence.listenersAfterUnmount = store.subscriberCount();
        };`,
      resolveDir: fileURLToPath(new URL('.', import.meta.url)),
    },
    bundle: true, format: 'iife', platform: 'browser', write: false,
    define: {'process.env.NODE_ENV': '"development"'},
  });
  const initial = Object.freeze({count: 3});
  const html = renderToString(createElement(Inventory, {
    store: makeStore(initial.count), getServerSnapshot: () => initial,
  }));
  const server = createServer((req, res) => {
    if (req.method !== 'GET') return res.writeHead(405).end();
    if (req.url === '/hydrate.js') {
      return res.writeHead(200, {'content-type': 'text/javascript'}).end(bundle.outputFiles[0].contents);
    }
    const variant = req.url === '/wrong-snapshot' ? 'wrong-snapshot' : 'correct';
    return res.writeHead(200, {'content-type': 'text/html; charset=utf-8'})
      .end(`<!doctype html><html lang="en"><meta charset="utf-8"><title>Inventory snapshots</title>
        <main><div id="inventory" data-initial-count="${initial.count}" data-variant="${variant}">${html}</div>
        <button id="remove-inventory" type="button">Remove inventory</button></main>
        <script defer src="/hydrate.js"></script></html>`);
  });
  let browser;
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const base = 'http://127.0.0.1:' + server.address().port;
    browser = await chromium.launch(process.env.TRAINING_CHROMIUM
      ? {executablePath: process.env.TRAINING_CHROMIUM}
      : {channel: 'chrome'});
    const plain = await browser.newPage({javaScriptEnabled: false});
    await plain.goto(base);
    assert.equal(await plain.locator('#inventory-count').textContent(), 'Available: 3');
    await plain.close();

    for (const wrongSnapshot of [false, true]) {
      const page = await browser.newPage();
      const uncaught = [];
      page.on('pageerror', error => uncaught.push(error.message));
      await page.goto(base + (wrongSnapshot ? '/wrong-snapshot' : '/correct'));
      await page.waitForFunction(() => document.querySelector('#inventory-count').textContent === 'Available: 4');
      await page.waitForFunction(() => window.evidence.commits.includes(4));
      const evidence = await page.evaluate(() => ({
        commits: window.evidence.commits,
        recoveries: window.evidence.recoveries.length,
        retained: window.evidence.node === document.querySelector('#inventory-count'),
      }));
      assert.deepEqual(evidence, wrongSnapshot
        ? {commits: [4], recoveries: 1, retained: false}
        : {commits: [3, 4], recoveries: 0, retained: true});
      if (!wrongSnapshot) {
        await page.getByRole('button', {name: 'Receive one item'}).press('Enter');
        await page.waitForFunction(() => window.evidence.commits.includes(5));
        assert.equal(await page.locator('#inventory-count').textContent(), 'Available: 5');
        await page.getByRole('button', {name: 'Remove inventory'}).press('Enter');
        assert.equal(await page.evaluate(() => window.evidence.listenersAfterUnmount), 0);
      }
      assert.deepEqual(uncaught, []);
      await page.close();
    }
  } finally {
    try { await browser?.close(); }
    finally { await new Promise(resolve => server.close(resolve)); }
  }
});

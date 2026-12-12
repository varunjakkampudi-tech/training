import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium} from '../mui-settings/node_modules/playwright-core/index.mjs';
import {createElement, useEffect, useId, useState} from 'react';
import {renderToString} from 'react-dom/server';

function Widget({name}) {
  const id = useId();
  const [count, setCount] = useState(0);
  useEffect(() => { window.widgetHydration.push(name); }, [name]);
  return createElement('section', null,
    createElement('label', {htmlFor: id + '-input'}, name + ' note'),
    createElement('input', {id: id + '-input', 'aria-describedby': id + '-hint'}),
    createElement('p', {id: id + '-hint'}, name + ' hint'),
    createElement('button', {type: 'button', onClick: () => setCount(n => n + 1)},
      name + ' clicks: ' + count));
}

const variants = new Map([
  ['distinct', {first: 'first-', second: 'second-'}],
  ['duplicate', {first: '', second: ''}],
  ['mismatch', {first: 'first-', second: 'second-'}],
]);

test('server and browser root prefixes preserve label targets and hydration', {timeout: 30_000}, async () => {
  const bundle = await build({
    stdin: {
      contents: `import {createElement, useEffect, useId, useState} from 'react';
        import {hydrateRoot} from 'react-dom/client';
        ${Widget.toString()}
        window.widgetHydration = [];
        window.ssrInputs = Array.from(document.querySelectorAll('input'));
        for (const root of document.querySelectorAll('[data-widget]')) {
          hydrateRoot(root, createElement(Widget, {name: root.dataset.widget}),
            {identifierPrefix: root.dataset.prefix});
        }`,
      resolveDir: fileURLToPath(new URL('.', import.meta.url)),
    },
    bundle: true, format: 'iife', platform: 'browser', write: false,
    define: {'process.env.NODE_ENV': '"development"'},
  });

  let browser;
  const server = createServer((req, res) => {
    if (req.method !== 'GET') return res.writeHead(405).end();
    if (req.url === '/hydrate.js') {
      return res.writeHead(200, {'content-type': 'text/javascript'})
        .end(bundle.outputFiles[0].contents);
    }
    const variant = req.url.slice(1);
    const prefixes = variants.get(variant);
    if (!prefixes) return res.writeHead(404).end();
    const roots = Object.entries(prefixes).map(([name, serverPrefix]) => {
      const clientPrefix = variant === 'mismatch' && name === 'second' ? 'wrong-' : serverPrefix;
      const markup = renderToString(createElement(Widget, {name}), {identifierPrefix: serverPrefix});
      return `<div data-widget="${name}" data-prefix="${clientPrefix}">${markup}</div>`;
    }).join('');
    res.writeHead(200, {'content-type': 'text/html; charset=utf-8'})
      .end(`<!doctype html><html lang="en"><meta charset="utf-8"><title>Two independent roots</title><main>${roots}</main><script defer src="/hydrate.js"></script></html>`);
  });

  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const base = 'http://127.0.0.1:' + server.address().port;
    browser = await chromium.launch(process.env.TRAINING_CHROMIUM
      ? {executablePath: process.env.TRAINING_CHROMIUM}
      : {channel: 'chrome'});

    async function inspect(mode, javaScriptEnabled = true) {
      const context = await browser.newContext({javaScriptEnabled});
      await context.route('**/*', route =>
        new URL(route.request().url()).origin === base ? route.continue() : route.abort());
      const page = await context.newPage();
      page.setDefaultTimeout(5_000);
      const diagnostics = [];
      page.on('console', message => {
        if (message.type() === 'error') diagnostics.push(message.text());
      });
      page.on('pageerror', error => diagnostics.push(error.message));
      await page.goto(base + '/' + mode);
      if (javaScriptEnabled) {
        await page.waitForFunction(() => window.widgetHydration?.length === 2);
      }
      return {page, context, diagnostics};
    }

    const plain = await inspect('distinct', false);
    try {
      await plain.page.getByText('second note', {exact: true}).click();
      assert.equal(await plain.page.locator(':focus').getAttribute('id'),
        await plain.page.locator('[data-widget=second] input').getAttribute('id'));
    } finally { await plain.context.close(); }

    const healthy = await inspect('distinct');
    try {
      const {page} = healthy;
      const state = await page.evaluate(() => {
        const inputs = Array.from(document.querySelectorAll('input'));
        return inputs.map((input, index) => ({
          id: input.id,
          sameNode: input === window.ssrInputs[index],
          ownLabel: input.labels.length === 1 &&
            input.labels[0].closest('[data-widget]') === input.closest('[data-widget]'),
          ownHint: document.getElementById(input.getAttribute('aria-describedby'))
            ?.closest('[data-widget]') === input.closest('[data-widget]'),
        }));
      });
      assert.equal(new Set(state.map(x => x.id)).size, 2);
      assert.ok(state.every(x => x.sameNode && x.ownLabel && x.ownHint));
      const button = page.getByRole('button', {name: 'second clicks: 0'});
      await button.focus();
      await page.keyboard.press('Enter');
      await page.getByRole('button', {name: 'second clicks: 1'}).waitFor();
      assert.deepEqual(healthy.diagnostics, []);
    } finally { await healthy.context.close(); }

    const duplicate = await inspect('duplicate');
    try {
      await duplicate.page.getByText('second note', {exact: true}).click();
      assert.equal(await duplicate.page.locator(':focus')
        .evaluate(input => input.closest('[data-widget]').dataset.widget), 'first');
      assert.deepEqual(duplicate.diagnostics, []);
    } finally { await duplicate.context.close(); }

    const mismatch = await inspect('mismatch');
    try {
      assert.ok(mismatch.diagnostics.some(message => /hydrat/i.test(message)),
        'a different initial client prefix must be diagnosed');
    } finally { await mismatch.context.close(); }
  } finally {
    try { await browser?.close(); }
    finally {
      if (server.listening) await new Promise(resolve => {
        server.close(resolve);
        server.closeAllConnections();
      });
    }
  }
});

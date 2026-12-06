import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import http from 'node:http';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const require = createRequire(import.meta.url);
const next = require.resolve('next/dist/bin/next');
const nonce = randomUUID();
const topics = new Map([['/inventory', { revision: 1, reads: 0 }], ['/catalog', { revision: 1, reads: 0 }]]);

async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server.address().port;
}

function launch(args, env) {
  const child = spawn(process.execPath, [next, ...args], {
    cwd: new URL('.', import.meta.url),
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  let log = '';
  for (const source of [child.stdout, child.stderr]) {
    source.setEncoding('utf8').on('data', (chunk) => {
      log = (log + chunk).slice(-16000);
    });
  }
  const done = once(child, 'close');
  return { child, done, log: () => log };
}

async function waitForApp(base, server) {
  for (let tries = 0; tries < 75 && server.child.exitCode === null; tries++) {
    let response;
    try {
      response = await fetch(base, { signal: AbortSignal.timeout(1200) });
    } catch {
      await delay(200);
      continue;
    }
    if (!response.ok) throw new Error('Application returned ' + response.status + '\n' + server.log());
    const body = await response.text();
    assert.match(body, /Synthetic store inventory/);
    return;
  }
  throw new Error('Next.js readiness timed out\n' + server.log());
}

const origin = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const topic = url.searchParams.get('run') === nonce ? topics.get(url.pathname) : undefined;
  if (!topic || req.method !== 'GET') {
    return res.writeHead(404).end();
  }
  topic.reads++;
  return res.writeHead(200, { 'content-type': 'application/json' })
    .end(JSON.stringify({ revision: topic.revision }));
});

let child;
let browser;
try {
  const fixturePort = await listen(origin);
  const env = {
    ...process.env,
    NEXT_TELEMETRY_DISABLED: '1',
    TRAINING_INVENTORY_ORIGIN: 'http://127.0.0.1:' + fixturePort + '/?run=' + nonce,
  };
  const build = launch(['build', '--webpack'], env);
  const timer = setTimeout(() => build.child.kill(), 120_000);
  try {
    const [code] = await build.done;
    if (code !== 0) throw new Error('Build failed\n' + build.log());
  } finally {
    clearTimeout(timer);
  }
  for (const topic of topics.values()) assert.equal(topic.reads, 0, 'build must not query the request fixture');

  const reservation = http.createServer();
  const port = await listen(reservation);
  await new Promise((resolve) => reservation.close(resolve));
  const base = 'http://127.0.0.1:' + port;
  child = launch(['start', '--hostname', '127.0.0.1', '--port', String(port)], env);
  await waitForApp(base, child);
  browser = await chromium.launch({ headless: true });
  const inventory = topics.get('/inventory');
  const catalog = topics.get('/catalog');
  const first = await browser.newPage();
  await first.goto(base);
  await first.getByText('Inventory revision: 1', { exact: true }).waitFor({ timeout: 8000 });
  await first.getByText('Catalog revision: 1', { exact: true }).waitFor({ timeout: 8000 });
  assert.deepEqual([inventory.reads, catalog.reads], [1, 1], 'warm reads must reuse both entries');

  inventory.revision = 2;
  catalog.revision = 2;
  const separate = await browser.newPage();
  await separate.goto(base);
  await separate.getByText('Inventory revision: 1', { exact: true }).waitFor({ timeout: 8000 });
  await separate.getByText('Catalog revision: 1', { exact: true }).waitFor({ timeout: 8000 });
  assert.deepEqual([inventory.reads, catalog.reads], [1, 1], 'fresh browser still sees the server cache');
  await separate.getByRole('button', { name: 'Refresh inventory' }).click();
  await separate.getByText('Inventory revision: 2', { exact: true }).waitFor({ timeout: 8000 });
  await separate.getByText('Catalog revision: 1', { exact: true }).waitFor({ timeout: 8000 });
  assert.deepEqual([inventory.reads, catalog.reads], [2, 1], 'only the inventory tag re-fetches');

  const confirm = await browser.newPage();
  await confirm.goto(base);
  await confirm.getByText('Inventory revision: 2', { exact: true }).waitFor({ timeout: 8000 });
  assert.deepEqual([inventory.reads, catalog.reads], [2, 1], 'updated entry is shared again');
  console.log('PASS: production build, stale data across browser contexts, targeted Server Action refresh, reads [2, 1].');
} finally {
  try {
    await browser?.close();
  } finally {
    if (child?.child) {
      child.child.kill();
      await child.done;
    }
    origin.closeAllConnections();
    if (origin.listening) await new Promise((resolve) => origin.close(resolve));
  }
}

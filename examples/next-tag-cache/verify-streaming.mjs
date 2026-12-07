import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import http from 'node:http';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const require = createRequire(import.meta.url);
const cli = require.resolve('next/dist/bin/next');
const nonce = randomUUID();
const diagnostic = 'fixture-private-detail-do-not-render';
const slots = new Map(['stream', 'browser', 'recovery'].map(ticket => [ticket, { reads: 0, pending: null }]));

function start(args, env) {
  const child = spawn(process.execPath, [cli, ...args], {
    cwd: new URL('.', import.meta.url), env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  });
  let transcript = '';
  for (const output of [child.stdout, child.stderr]) {
    output.setEncoding('utf8').on('data', value => { transcript = (transcript + value).slice(-16000); });
  }
  return { child, closed: once(child, 'close'), transcript: () => transcript };
}

async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server.address().port;
}

function stop(server) {
  if (!server.listening) return Promise.resolve();
  return new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
    server.closeAllConnections();
  });
}

async function until(condition, message, timeout = 8000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await condition()) return;
    await delay(30);
  }
  throw new Error(message);
}

const origin = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const ticket = url.pathname.match(/^\/status\/([a-z]+)$/)?.[1];
  const slot = url.searchParams.get('run') === nonce ? slots.get(ticket) : null;
  if (req.method !== 'GET' || !slot) return res.writeHead(404).end();
  if (slot.pending) return res.writeHead(409).end();
  slot.reads++;
  slot.pending = res;
  res.once('close', () => { if (slot.pending === res) slot.pending = null; });
});

async function waitForRequest(ticket, count) {
  const slot = slots.get(ticket);
  await until(() => slot.reads === count && slot.pending, 'Origin did not see request ' + ticket + ':' + count);
}

function release(ticket, status, body) {
  const slot = slots.get(ticket);
  assert.ok(slot.pending, 'cannot release a request that is not gated');
  const response = slot.pending;
  slot.pending = null;
  response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  response.end(JSON.stringify(body));
}

let app, browser, rawRequest;
try {
  const originPort = await listen(origin);
  const env = {
    ...process.env,
    NEXT_TELEMETRY_DISABLED: '1',
    TRAINING_DISPATCH_ORIGIN: 'http://127.0.0.1:' + originPort + '/?run=' + nonce,
  };
  const build = start(['build', '--webpack'], env);
  const limit = setTimeout(() => build.child.kill(), 120_000);
  try {
    const [code] = await build.closed;
    if (code !== 0) throw new Error('Production build failed\n' + build.transcript());
  } finally {
    clearTimeout(limit);
  }
  assert.deepEqual([...slots.values()].map(slot => slot.reads), [0, 0, 0]);

  const reservation = http.createServer();
  const appPort = await listen(reservation);
  await stop(reservation);
  const base = 'http://127.0.0.1:' + appPort;
  app = start(['start', '--hostname', '127.0.0.1', '--port', String(appPort)], env);
  await until(async () => {
    if (app.child.exitCode !== null) throw new Error(app.transcript());
    if (!/Ready in/.test(app.transcript())) return false;
    try {
      const res = await fetch(base + '/__training_dispatch_ready', { signal: AbortSignal.timeout(500) });
      await res.body?.cancel();
      return res.status === 404;
    } catch {
      return false;
    }
  }, 'Production server did not become ready', 12000);

  let initialStatus, rawError, rawText = '', rawEnded = false;
  rawRequest = http.get(base + '/dispatch/stream', response => {
    initialStatus = response.statusCode;
    response.setEncoding('utf8').on('data', chunk => { rawText += chunk; });
    response.once('end', () => { rawEnded = true; });
    response.once('error', error => { rawError = error; });
  }).once('error', error => { rawError = error; });
  await waitForRequest('stream', 1);
  await until(() => {
    if (rawError) throw rawError;
    return rawText.includes('<p role="status">Checking dispatch status');
  }, 'Fallback markup did not arrive with origin still held');
  assert.equal(initialStatus, 200);
  assert.equal(rawEnded, false);
  assert.doesNotMatch(rawText, /Dispatch confirmed/);
  release('stream', 200, { revision: 1 });
  await until(() => {
    if (rawError) throw rawError;
    return rawEnded;
  }, 'Response did not finish after the origin gate opened');
  assert.match(rawText, /Dispatch confirmed/);
  console.log('PASS: raw HTTP sent fallback bytes before release and final content after release.');

  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  await page.goto(base + '/dispatch/browser', { waitUntil: 'commit', timeout: 8000 });
  await waitForRequest('browser', 1);
  const status = page.getByRole('status').filter({ hasText: 'Checking dispatch status' });
  await status.waitFor({ state: 'visible', timeout: 8000 });
  assert.equal(await page.getByRole('heading', { name: 'Dispatch confirmed' }).isVisible(), false);
  release('browser', 200, { revision: 2 });
  await page.getByRole('heading', { name: 'Dispatch confirmed' }).waitFor({ timeout: 8000 });
  await page.getByText('Revision: 2', { exact: true }).waitFor({ timeout: 8000 });
  await status.waitFor({ state: 'hidden', timeout: 8000 });

  const failing = await page.goto(base + '/dispatch/recovery', { waitUntil: 'commit', timeout: 8000 });
  await waitForRequest('recovery', 1);
  await status.waitFor({ timeout: 8000 });
  assert.equal(failing.status(), 200, 'headers start before the downstream request fails');
  release('recovery', 503, { detail: diagnostic });
  await page.getByRole('heading', { name: 'Dispatch status unavailable' }).waitFor({ timeout: 8000 });
  await page.getByRole('alert').filter({ hasText: 'No dispatch was changed' }).waitFor({ timeout: 8000 });
  assert.doesNotMatch(await page.content(), new RegExp(diagnostic));
  assert.equal(await page.getByRole('heading', { name: 'Dispatch status', exact: true }).isVisible(), true);
  await page.keyboard.press('Tab');
  const retry = page.getByRole('button', { name: 'Retry status request' });
  assert.equal(await retry.evaluate(button => button === document.activeElement), true);
  await page.keyboard.press('Enter');
  await waitForRequest('recovery', 2);
  await status.waitFor({ state: 'visible', timeout: 8000 });
  release('recovery', 200, { revision: 3 });
  await page.getByRole('heading', { name: 'Dispatch confirmed' }).waitFor({ timeout: 8000 });
  await page.getByText('Revision: 3', { exact: true }).waitFor({ timeout: 8000 });
  assert.equal(await page.getByRole('heading', { name: 'Dispatch status unavailable' }).isVisible(), false);
  assert.deepEqual([...slots.values()].map(slot => slot.reads), [1, 1, 2]);
  console.log('PASS: Chromium showed delayed success, a sanitized late error, and keyboard retry against a new origin request.');
} catch (error) {
  if (app) console.error(app.transcript());
  throw error;
} finally {
  rawRequest?.destroy();
  try {
    await browser?.close();
  } finally {
    if (app) {
      app.child.kill();
      await app.closed;
    }
    await stop(origin);
  }
}

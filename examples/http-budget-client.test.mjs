import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { fetchWithBudget } from './http-budget-client.mjs';

async function start(t, handle) {
  const server = createServer(handle);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => {
    server.close(resolve);
    server.closeAllConnections();
  }));
  return 'http://127.0.0.1:' + server.address().port + '/';
}

test('real HTTP 503 then 200 use one budget and two safe attempts', {timeout: 5000}, async (t) => {
  let hits = 0;
  const endpoint = await start(t, (_request, response) => {
    if (++hits === 1) return response.writeHead(503, {'retry-after': '0'}).end('try later');
    response.end('reservation confirmed');
  });
  assert.deepEqual(await fetchWithBudget(endpoint, {budgetMs: 2000}),
    {status: 200, text: 'reservation confirmed', attempts: 2});
  assert.equal(hits, 2);
});

test('caller abort during actual Retry-After wait prevents a second HTTP request', {timeout: 5000}, async (t) => {
  let hits = 0;
  const endpoint = await start(t, (_request, response) => {
    hits++;
    response.writeHead(503, {'retry-after': '2'}).end('try later');
  });
  const controller = new AbortController();
  const reason = new Error('caller moved to a different screen');
  let selected;
  let abortScheduledAt;
  await assert.rejects(fetchWithBudget(endpoint, {
    budgetMs: 3500, signal: controller.signal,
    onBackoff(info) {
      selected = info;
      abortScheduledAt = performance.now();
      // The sleep starts in this turn; the next event loop turn aborts it.
      setImmediate(() => controller.abort(reason));
    },
  }), (error) => error === reason);
  assert.deepEqual(selected, {attempt: 1, delayMs: 2000});
  assert.ok(performance.now() - abortScheduledAt < 1000, 'cancellation did not interrupt the wait');
  assert.equal(hits, 1);
});

test('deadline aborts a stalled body even after a 200 response begins', {timeout: 5000}, async (t) => {
  let hits = 0;
  let sent;
  let closed;
  const started = new Promise((resolve) => { sent = resolve; });
  const disconnected = new Promise((resolve) => { closed = resolve; });
  const endpoint = await start(t, (_request, response) => {
    hits++;
    response.once('close', closed);
    response.writeHead(200, {'content-type': 'text/plain'});
    response.write('start');
    sent();
  });
  const running = fetchWithBudget(endpoint, {budgetMs: 500});
  const rejected = assert.rejects(running, {name: 'TimeoutError'});
  await started;
  await rejected;
  await disconnected;
  assert.equal(hits, 1);
});

test('deadline budget too small for Retry-After returns original response, no replay', {timeout: 5000}, async (t) => {
  let hits = 0;
  const endpoint = await start(t, (_request, response) => {
    hits++;
    response.writeHead(429, {'retry-after': '5'}).end('rate limited');
  });
  assert.deepEqual(await fetchWithBudget(endpoint, {budgetMs: 1200}),
    {status: 429, text: 'rate limited', attempts: 1});
  assert.equal(hits, 1);
});

test('already-cancelled call never contacts fixture; redirects and oversized bodies fail', {timeout: 5000}, async (t) => {
  const paths = [];
  const endpoint = await start(t, (request, response) => {
    paths.push(request.url);
    if (request.url === '/jump') return response.writeHead(302, {location: '/large'}).end();
    response.end('a'.repeat(2049));
  });
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(fetchWithBudget(endpoint, {budgetMs: 2000, signal: controller.signal}),
    {name: 'AbortError'});
  await assert.rejects(fetchWithBudget(endpoint + 'jump', {budgetMs: 2000}), TypeError);
  await assert.rejects(fetchWithBudget(endpoint + 'large', {budgetMs: 2000}), RangeError);
  assert.deepEqual(paths, ['/jump', '/large']);
});

import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer, request } from 'node:http';
import { createRequire } from 'node:module';
import { setImmediate } from 'node:timers/promises';

const require = createRequire(import.meta.url);
const installed = process.env.TRAINING_EXPRESS || 'express';
const express = require(installed);
const { version } = require(require.resolve(installed + '/package.json'));
assert.equal(version, '5.2.1', 'This lab verifies Express 5.2.1');
const contextualId = new AsyncLocalStorage();

function makeApp(trust) {
  const app = express();
  let writes = 0;
  app.disable('x-powered-by');
  app.set('trust proxy', trust);
  app.use((_req, res, next) => {
    const id = randomUUID();
    res.setHeader('x-request-id', id);
    contextualId.run({ id }, next);
  });
  app.use(express.json({ limit: '4kb' }));
  app.post('/tickets', (req, res, next) => {
    if (typeof req.body?.topic !== 'string' || !/^[a-z]{3,24}$/.test(req.body.topic)) {
      return res.status(422).json({ id: contextualId.getStore().id, code: 'invalid_topic' });
    }
    next();
  }, async (req, res) => {
    const id = contextualId.getStore().id;
    await setImmediate();
    assert.equal(contextualId.getStore().id, id);
    writes += 1;
    res.status(201).json({ id, topic: req.body.topic, client: req.ip,
      protocol: req.protocol, host: req.hostname });
  });
  app.use((_req, res) => res.status(404).json({ id: contextualId.getStore().id, code: 'not_found' }));
  app.use((err, _req, res, next) => {
    if (res.headersSent) return next(err);
    const id = contextualId.getStore().id;
    if (err.type === 'entity.parse.failed') return res.status(400).json({ id, code: 'invalid_json' });
    if (err.type === 'entity.too.large') return res.status(413).json({ id, code: 'body_too_large' });
    res.status(500).json({ id, code: 'internal_error' });
  });
  return { app, written: () => writes };
}

const servers = [];
async function listen(server) {
  servers.push(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server.address().port;
}

function makeProxy(port) {
  return createServer((incoming, response) => {
    if (incoming.url !== '/tickets' || incoming.method !== 'POST') {
      response.writeHead(404).end();
      return;
    }
    // Use a fixed upstream and build a new allowlisted header set. Do not pass through caller-provided forwarding headers.
    const backend = request({ hostname: '127.0.0.1', port, path: '/tickets', method: 'POST',
      headers: { 'content-type': incoming.headers['content-type'] || 'application/json',
        'x-forwarded-for': '192.0.2.10', 'x-forwarded-proto': 'https',
        'x-forwarded-host': 'proxy.fixture.invalid' } }, upstream => {
      response.writeHead(upstream.statusCode, upstream.headers);
      upstream.pipe(response);
    });
    backend.setTimeout(3000, () => backend.destroy(new Error('fixture timeout')));
    backend.once('error', () => {
      if (response.headersSent) response.destroy();
      else response.writeHead(502).end();
    });
    response.once('close', () => backend.destroy());
    incoming.pipe(backend);
  });
}

async function call(port, path, { body, headers } = {}) {
  const response = await fetch('http://127.0.0.1:' + port + path, {
    method: body === undefined ? 'GET' : 'POST',
    body, headers: { 'content-type': 'application/json', ...headers },
    signal: AbortSignal.timeout(5000),
  });
  const data = await response.json();
  assert.match(data.id, /^[0-9a-f-]{36}$/);
  assert.equal(data.id, response.headers.get('x-request-id'));
  return { status: response.status, ...data };
}

try {
  const direct = makeApp(false);
  const backend = makeApp('loopback');
  const directPort = await listen(createServer(direct.app));
  const backendPort = await listen(createServer(backend.app));
  const proxyPort = await listen(makeProxy(backendPort));

  const malformed = await call(directPort, '/tickets', { body: '{' });
  assert.deepEqual([malformed.status, malformed.code], [400, 'invalid_json']);
  const tooLarge = await call(directPort, '/tickets', { body: JSON.stringify({ topic: 'x'.repeat(4096) }) });
  assert.deepEqual([tooLarge.status, tooLarge.code], [413, 'body_too_large']);
  const rejected = await call(directPort, '/tickets', { body: '{"topic":"x"}' });
  assert.deepEqual([rejected.status, rejected.code], [422, 'invalid_topic']);
  const absent = await call(directPort, '/missing');
  assert.deepEqual([absent.status, absent.code], [404, 'not_found']);
  assert.equal(direct.written(), 0);

  const metadata = { 'x-forwarded-for': '192.0.2.11', 'x-forwarded-proto': 'https',
    'x-forwarded-host': 'client.fixture.invalid' };
  const [left, right, forwarded] = await Promise.all([
    call(directPort, '/tickets', { body: '{"topic":"billing"}', headers: metadata }),
    call(directPort, '/tickets', { body: '{"topic":"support"}' }),
    call(proxyPort, '/tickets', { body: '{"topic":"delivery"}', headers: metadata }),
  ]);
  assert.equal(new Set([left.id, right.id, forwarded.id]).size, 3);
  assert.deepEqual([left.status, left.topic, left.client, left.protocol, left.host],
    [201, 'billing', '127.0.0.1', 'http', '127.0.0.1']);
  assert.deepEqual([right.status, right.topic], [201, 'support']);
  assert.deepEqual([forwarded.status, forwarded.topic, forwarded.client, forwarded.protocol, forwarded.host],
    [201, 'delivery', '192.0.2.10', 'https', 'proxy.fixture.invalid']);
  assert.equal(direct.written(), 2);
  assert.equal(backend.written(), 1);
  console.log('PASS: Express ' + version + ' on ' + process.version +
    ', order, 400/404/413/422, concurrent request IDs and direct-versus-proxy baseline');
} finally {
  await Promise.all(servers.filter(server => server.listening).map(server => new Promise((yes, no) => {
    server.close(error => error ? no(error) : yes());
    server.closeAllConnections();
  })));
  assert.ok(servers.every(server => !server.listening));
  console.log('Cleanup verified: all fixture listeners closed');
}

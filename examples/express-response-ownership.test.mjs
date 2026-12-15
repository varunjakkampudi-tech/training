import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, get } from 'node:http';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const installed = process.env.TRAINING_EXPRESS || 'express';
const express = require(installed);
assert.equal(require(installed + '/package.json').version, '5.2.1');

async function exchange(path) {
  const events = [];
  const app = express();
  app.set('env', 'test');
  let releasePartial;
  const partialObserved = new Promise(resolve => { releasePartial = resolve; });
  app.use((_req, res, next) => {
    events.push('start');
    res.setHeader('x-fixture-id', 'training-1');
    next();
  });
  app.get('/rejected', (_req, res) => {
    events.push('policy-response');
    return res.status(422).json({ code: 'bad_input' });
  }, () => { events.push('unexpected-fallthrough'); });
  app.get('/throws', async () => {
    events.push('async-route');
    await Promise.resolve();
    throw new Error('synthetic internal detail');
  });
  app.get('/partial', async (_req, res) => {
    events.push('write');
    res.type('text/plain').write('first chunk');
    // The client confirms that the bytes crossed the socket before failing.
    await partialObserved;
    throw new Error('synthetic late failure');
  });
  app.use((_req, res) => {
    events.push('not-found');
    res.status(404).json({ code: 'not_found' });
  });
  app.use((error, _req, res, next) => {
    if (res.headersSent) {
      events.push('delegate-committed');
      return next(error);
    }
    events.push('map-before-send');
    return res.status(500).json({ code: 'internal_error' });
  });

  const server = createServer(app);
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const observed = await new Promise((resolve, reject) => {
      const req = get({ host: '127.0.0.1', port: server.address().port, path, agent: false }, res => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', text => { body += text; releasePartial(); });
        res.on('error', error => {
          if (error.code !== 'ECONNRESET') reject(error);
        });
        res.once('close', () => {
          resolve({ status: res.statusCode, id: res.headers['x-fixture-id'], body, complete: res.complete });
        });
      });
      req.on('error', reject);
      req.setTimeout(4000, () => req.destroy(new Error('fixture request timed out')));
    });
    return { ...observed, events };
  } finally {
    releasePartial();
    if (server.listening) {
      const closed = new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
      server.closeAllConnections();
      await closed;
    }
  }
}

test('validation ends its branch and never gives a downstream handler response ownership', async () => {
  const res = await exchange('/rejected');
  assert.deepEqual(res, { status: 422, id: 'training-1', body: '{"code":"bad_input"}', complete: true,
    events: ['start', 'policy-response'] });
});

test('missing route is distinct from a returned Promise rejecting before headers', async () => {
  const missing = await exchange('/absent');
  assert.deepEqual(missing, { status: 404, id: 'training-1', body: '{"code":"not_found"}', complete: true,
    events: ['start', 'not-found'] });
  const failure = await exchange('/throws');
  assert.deepEqual(failure, { status: 500, id: 'training-1', body: '{"code":"internal_error"}', complete: true,
    events: ['start', 'async-route', 'map-before-send'] });
});

test('a committed status and received prefix are not a complete response after rejection', async () => {
  const res = await exchange('/partial');
  assert.deepEqual(res, { status: 200, id: 'training-1', body: 'first chunk', complete: false,
    events: ['start', 'write', 'delegate-committed'] });
});

test('mounted router returns a Location that a client can follow on both aliases', async () => {
  const app = express();
  const router = express.Router();
  router.post('/receipts', (req, res) => {
    const location = req.baseUrl + '/receipts/demo-1';
    res.location(location).status(201).json({
      mount: req.baseUrl,
      remaining: req.url,
      original: req.originalUrl,
    });
  });
  router.get('/receipts/demo-1', (_req, res) => res.json({ id: 'demo-1' }));
  app.use(['/api/v1', '/preview'], router);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const origin = 'http://127.0.0.1:' + server.address().port;
    for (const mount of ['/api/v1', '/preview']) {
      const created = await fetch(origin + mount + '/receipts?source=lesson', { method: 'POST' });
      assert.equal(created.status, 201);
      assert.deepEqual(await created.json(), {
        mount,
        remaining: '/receipts?source=lesson',
        original: mount + '/receipts?source=lesson',
      });
      const location = created.headers.get('location');
      assert.equal(location, mount + '/receipts/demo-1');
      const receipt = await fetch(origin + location);
      assert.equal(receipt.status, 200);
      assert.deepEqual(await receipt.json(), { id: 'demo-1' });
    }
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

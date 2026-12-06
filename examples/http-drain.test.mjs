import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, get } from 'node:http';
import test from 'node:test';
import { createHttpDrain } from './http-drain.mjs';

function request(port) {
  return new Promise((resolve, reject) => {
    const req = get({ host: '127.0.0.1', port, agent: false }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { body += chunk; });
      res.once('error', reject);
      res.once('end', () => resolve({ status: res.statusCode, body }));
    });
    req.once('error', reject);
  });
}

async function fixture(t, handle, closeResources) {
  const server = createServer(handle);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = server.address().port;
  t.after(() => {
    if (server.listening) server.close();
    server.closeAllConnections();
  });
  return { port, drain: createHttpDrain(server, closeResources) };
}

test('waits for accepted response before closing resources; new connections stop', { timeout: 3000 }, async (t) => {
  const started = Promise.withResolvers();
  const events = [];
  let cleanupCalls = 0;
  const { port, drain } = await fixture(t, (_req, response) => {
    started.resolve(response);
  }, async () => { cleanupCalls += 1; events.push('resources closed'); });

  const accepted = request(port);
  const response = await started.promise;
  assert.equal(drain.isDraining(), false);
  const stopped = drain.stop();
  assert.equal(stopped, drain.stop());
  assert.equal(drain.isDraining(), true);
  await assert.rejects(request(port), { code: 'ECONNREFUSED' });
  assert.equal(cleanupCalls, 0);

  response.once('finish', () => events.push('response finished'));
  response.end('complete');
  assert.deepEqual(await accepted, { status: 200, body: 'complete' });
  assert.deepEqual(await stopped, { forced: false });
  assert.deepEqual(events, ['response finished', 'resources closed']);
  assert.equal(cleanupCalls, 1);
});

test('the socket deadline ends a parked response and closes resources', { timeout: 3000 }, async (t) => {
  const started = Promise.withResolvers();
  const deadline = new AbortController();
  let cleanupCalls = 0;
  const { port, drain } = await fixture(t, () => { started.resolve(); }, async () => {
    cleanupCalls += 1;
  });
  const accepted = assert.rejects(request(port), { code: 'ECONNRESET' });
  await started.promise;
  const stopped = drain.stop(deadline.signal);
  assert.equal(cleanupCalls, 0);
  deadline.abort(); // Deterministic stand-in for an expired network-drain timer.
  await accepted;
  assert.deepEqual(await stopped, { forced: true });
  assert.equal(cleanupCalls, 1);
});

test('resource cleanup failures remain visible to the signal handler', { timeout: 3000 }, async (t) => {
  const { drain } = await fixture(t, () => {}, async () => { throw Error('cannot close pool'); });
  await assert.rejects(drain.stop(), /cannot close pool/);
});

import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, get } from 'node:http';
import { test } from 'node:test';

async function observeResponse({ disconnect }) {
  let record;
  const observation = new Promise(resolve => { record = resolve; });
  const server = createServer((_request, response) => {
    let sawFinish = false;
    response.once('finish', () => { sawFinish = true; });
    response.once('close', () => record({
      status: response.statusCode,
      sawFinish,
      outcome: response.writableFinished ? 'completed_write' : 'interrupted',
    }));

    if (disconnect) {
      // Expose a prefix, but deliberately leave the response open.
      response.write('prefix');
    } else {
      response.end('complete');
    }
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  let clientStatus;
  let clientBody = '';
  let deadline;
  let recordClientEnd;
  const clientEnd = new Promise(resolve => { recordClientEnd = resolve; });
  const request = get({
    host: '127.0.0.1', port: server.address().port, agent: false,
  }, response => {
    clientStatus = response.statusCode;
    response.setEncoding('utf8');
    response.once('end', recordClientEnd);
    response.on('error', () => {}); // Expected after intentional disconnect.
    response.on('data', chunk => {
      clientBody += chunk;
      if (disconnect) request.destroy();
    });
  });
  request.on('error', () => {}); // Missing observations still fail the deadline.

  try {
    const bounded = new Promise((_, reject) => {
      deadline = setTimeout(() => reject(new Error('response close not observed')), 2_000);
    });
    const [serverObservation] = await Promise.race([
      Promise.all(disconnect ? [observation] : [observation, clientEnd]),
      bounded,
    ]);
    return { ...serverObservation, clientStatus, clientBody };
  } finally {
    clearTimeout(deadline);
    request.destroy();
    await new Promise(resolve => server.close(resolve));
  }
}

test('a normal response closes after finishing the server write', async () => {
  assert.deepEqual(await observeResponse({ disconnect: false }), {
    status: 200, sawFinish: true, outcome: 'completed_write',
    clientStatus: 200, clientBody: 'complete',
  });
});

test('a disconnect after HTTP 200 headers can interrupt the server write', async () => {
  assert.deepEqual(await observeResponse({ disconnect: true }), {
    status: 200, sawFinish: false, outcome: 'interrupted',
    clientStatus: 200, clientBody: 'prefix',
  });
});

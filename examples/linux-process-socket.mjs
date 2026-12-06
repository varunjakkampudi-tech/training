import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer, get } from 'node:http';
import { fileURLToPath } from 'node:url';

const port = 18080;
const url = 'http://127.0.0.1:' + port + '/ready';
const exitTimeout = 5000;

async function isListening() {
  const expected = '0100007F:' + port.toString(16).toUpperCase();
  const table = await readFile('/proc/net/tcp', 'utf8');
  return table.trim().split('\n').slice(1).some(row => {
    const [, local, , state] = row.trim().split(/\s+/);
    return local === expected && state === '0A';
  });
}

function probe() {
  return new Promise((resolve, reject) => {
    const request = get(url, { signal: AbortSignal.timeout(2000) }, response => {
      response.resume();
      response.once('end', () => resolve(response.statusCode));
      response.once('error', reject);
    });
    request.once('error', reject);
  });
}

if (process.argv[2] === 'fixture') {
  const mode = process.argv[3];
  if (mode === 'failed') {
    console.error('synthetic configuration startup failure');
    process.exitCode = 23;

  } else if (mode === 'idle') {
    setInterval(() => {}, 1000);
    console.log('started');
  } else {
    const server = createServer((_, response) => {
      response.writeHead(mode === 'degraded' ? 503 : 200).end();
    });
    server.listen(port, '127.0.0.1', () => console.log('started'));

  }
} else {
  assert.equal(process.platform, 'linux', 'run this exercise inside the isolated Linux container');
  const checkStopped = async () => {
    assert.equal(await isListening(), false);
    await assert.rejects(probe(), { code: 'ECONNREFUSED' });
  };
  await checkStopped();
  console.log('No fixture: no listening socket; connection refused.');
  for (const mode of ['failed', 'idle', 'degraded', 'recovered']) {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), 'fixture', mode], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stderr = '';
    child.stderr.setEncoding('utf8').on('data', piece => { stderr += piece; });
    const closed = once(child, 'close', { signal: AbortSignal.timeout(exitTimeout) });
    try {
      if (mode === 'failed') {
        const [code] = await closed;
        assert.equal(code, 23);
        assert.match(stderr, /synthetic configuration startup failure/);
        await checkStopped();
        console.log('Startup failure: exit 23 and startup log; no listener.');
        continue;
      }
      const ready = once(child.stdout, 'data', { signal: AbortSignal.timeout(exitTimeout) }).then(([data]) => data.toString().trim());
      assert.equal(await Promise.race([ready, closed.then(([code]) => { throw new Error('Fixture exited: ' + code + ' ' + stderr); })]), 'started');
      const status = await readFile('/proc/' + child.pid + '/status', 'utf8');
      const parent = status.match(/^PPid:\s+(\d+)$/m)?.[1];
      assert.equal(Number(parent), process.pid);
      assert.doesNotMatch(status, /^State:\s+[ZX]/m);
      if (mode === 'idle') {
        await checkStopped();
        console.log('Running process: PID exists; no listener; connection refused.');
      } else {
        const status = mode === 'degraded' ? 503 : 200;
        assert.equal(await isListening(), true);
        assert.equal(await probe(), status);
        console.log(mode + ': PID exists, listening socket and HTTP ' + status + '.');
      }
    } finally {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
      try {
        await closed;
      } catch (error) {
        child.kill('SIGKILL');
        throw error;
      }
    }
    await checkStopped();
  }
  console.log('PASS: all fixture children and listeners gone.');
}

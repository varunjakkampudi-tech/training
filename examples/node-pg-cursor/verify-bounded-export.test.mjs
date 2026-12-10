import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer, get } from 'node:http';
import { createServer as reserveSocket } from 'node:net';
import { isAbsolute, join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';

const ROWS = 6001;
const BATCH = 32;
const PAYLOAD = 'x'.repeat(4096);
const HIGH_WATER = 256 * 1024;
const FETCH = `FETCH FORWARD ${BATCH} FROM training_export`;
const APP = 'training_bounded_export';
const encodeRow = (id, body) => JSON.stringify({ id, body }) + '\n';

async function availableLoopbackPort() {
  const probe = reserveSocket();
  const listening = once(probe, 'listening');
  probe.listen(0, '127.0.0.1');
  await listening;
  const { port } = probe.address();
  const closed = once(probe, 'close');
  probe.close();
  await closed;
  return port;
}

// No database URI, external hostname, or reusable fixture is accepted.
async function withDatabase(action) {
  const bin = process.env.TRAINING_PG_BIN;
  assert.ok(
    bin && isAbsolute(bin),
    'Set TRAINING_PG_BIN to an absolute PostgreSQL 17 bin directory'
  );
  assert.equal(process.platform, 'linux', 'This fixture is written for native PostgreSQL on Linux');
  assert.notEqual(process.getuid(), 0, 'Run initdb and PostgreSQL as a non-root user');
  const root = await mkdtemp('/tmp/training-pg-export-');
  const data = join(root, 'data');
  const pwfile = join(root, 'admin-password');
  const password = randomBytes(24).toString('hex');
  let child, admin, pool;
  let childStatus;
  try {
    const config = {
      host: '127.0.0.1',
      port: await availableLoopbackPort(),
      password,
      database: 'postgres',
      user: 'training_export_admin',
      ssl: false,
      connectionTimeoutMillis: 500,
      statement_timeout: 5000,
      options: ''
    };
    await writeFile(pwfile, password + '\n', { mode: 0o600, flag: 'wx' });
    execFileSync(
      join(bin, 'initdb'),
      [
        '--no-locale',
        '--encoding=UTF8',
        '--auth-local=reject',
        '--auth-host=scram-sha-256',
        '--pwfile=' + pwfile,
        '--username=training_export_admin',
        '-D',
        data
      ],
      { timeout: 15000, stdio: ['ignore', 'ignore', 'pipe'] }
    );
    await rm(pwfile);
    child = spawn(
      join(bin, 'postgres'),
      [
        '-D',
        data,
        '-p',
        String(config.port),
        '-c',
        'listen_addresses=127.0.0.1',
        '-c',
        'unix_socket_directories=',
        '-c',
        'shared_buffers=16MB'
      ],
      { stdio: ['ignore', 'ignore', 'pipe'] }
    );
    childStatus = new Promise((resolve) => {
      child.once('error', (error) => resolve({ error }));
      child.once('exit', (code, signal) => resolve({ code, signal }));
    });
    let logs = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => {
      logs = (logs + chunk).slice(-4096);
    });
    const readyBy = performance.now() + 6000;
    while (!admin && performance.now() < readyBy) {
      assert.equal(child.exitCode, null, logs);
      const candidate = new pg.Client(config);
      try {
        await candidate.connect();
        admin = candidate;
      } catch {
        await candidate.end();
        await delay(25);
      }
    }
    assert.ok(admin, logs || 'Private PostgreSQL did not start');
    assert.equal((await admin.query('SHOW data_directory')).rows[0].data_directory, data);
    assert.equal(
      (await admin.query('SHOW listen_addresses')).rows[0].listen_addresses,
      '127.0.0.1'
    );
    const version = (await admin.query('SHOW server_version_num')).rows[0].server_version_num;
    assert.equal(Math.floor(Number(version) / 10000), 17);
    const readerPassword = randomBytes(24).toString('hex');
    await admin.query("CREATE ROLE training_export_reader LOGIN PASSWORD '" + readerPassword + "'");
    pool = new pg.Pool({
      ...config,
      password: readerPassword,
      user: 'training_export_reader',
      application_name: APP,
      max: 1
    });
    return await action({ admin, pool, version });
  } finally {
    try {
      await pool?.end();
    } finally {
      try {
        await admin?.end();
      } finally {
        try {
          if (child?.pid && child.exitCode === null) {
            child.kill('SIGINT');
            const timeout = setTimeout(() => child.kill('SIGKILL'), 5000).unref();
            const status = await childStatus;
            clearTimeout(timeout);
            assert.deepEqual(
              status,
              { code: 0, signal: null },
              'Private PostgreSQL did not stop cleanly'
            );
          }
        } finally {
          await rm(root, { recursive: true, force: true });
        }
      }
    }
  }
}

function serveExport(pool, observer) {
  return createServer({ highWaterMark: HIGH_WATER }, async (request, response) => {
    if (request.url !== '/shipments.ndjson' || request.method !== 'GET') {
      response.writeHead(404).end();
      return;
    }
    observer.requestCount++;
    const abort = new AbortController();
    response.once('close', () => abort.abort());
    const stats = {
      batches: 0,
      rows: 0,
      bytes: 0,
      waits: 0,
      waitId: 0,
      waiting: false,
      maxBatch: 0,
      peakQueued: 0,
      committed: false,
      rolledBack: false
    };
    let client,
      active = false,
      discard = false,
      failure;
    observer.current = () => ({ ...stats });
    try {
      client = await pool.connect();
      abort.signal.throwIfAborted();
      await client.query('BEGIN READ ONLY');
      active = true;
      await client.query(`DECLARE training_export NO SCROLL CURSOR FOR
        SELECT id, repeat('x',4096) AS body FROM generate_series(1,${ROWS}) AS id`);
      response.writeHead(200, { 'content-type': 'application/x-ndjson', connection: 'close' });
      while (true) {
        abort.signal.throwIfAborted();
        const { rows } = await client.query(FETCH);
        stats.batches++;
        stats.maxBatch = Math.max(stats.maxBatch, rows.length);
        abort.signal.throwIfAborted();
        if (rows.length) {
          const chunk = rows.map((row) => encodeRow(row.id, row.body)).join('');
          stats.rows += rows.length;
          stats.bytes += Buffer.byteLength(chunk);
          const canWrite = response.write(chunk);
          stats.peakQueued = Math.max(stats.peakQueued, response.writableLength);
          if (!canWrite) {
            stats.waitId = ++stats.waits;
            stats.waiting = true;
            try {
              await once(response, 'drain', { signal: abort.signal });
            } finally {
              stats.waiting = false;
            }
          }
        }
        if (rows.length < BATCH) break;
      }
      abort.signal.throwIfAborted();
      await client.query('CLOSE training_export');
      await client.query('COMMIT');
      active = false;
      stats.committed = true;
      response.end();
    } catch (error) {
      if (!abort.signal.aborted) {
        failure = error;
        response.destroy();
      }
    } finally {
      if (active) {
        try {
          await client.query('ROLLBACK');
          stats.rolledBack = true;
        } catch (error) {
          discard = true;
          failure ??= error;
        }
      }
      client?.release(discard);
      observer.complete({ ...stats, discard, failure });
    }
  });
}

function openResponse(url) {
  return new Promise((resolve, reject) => {
    const request = get(url, { agent: false }, (response) => {
      response.pause();
      // Always keep a listener for the case that the test aborts a paused reader.
      response.on('error', reject);
      resolve(response);
    });
    request.once('error', reject);
    request.setTimeout(10000, () => request.destroy(new Error('HTTP fixture inactivity limit')));
  });
}

async function waitForStableBackpressure(observer, admin, pid) {
  const expires = performance.now() + 7000;
  while (performance.now() < expires) {
    const snapshot = observer.current();
    if (snapshot.waiting) {
      // The held client keeps kernel/Node queues full. Independently ask PostgreSQL
      // what the reader connection is doing, rather than inferring from app metrics.
      const {
        rows: [state]
      } = await admin.query(
        'SELECT state,query FROM pg_stat_activity WHERE pid=$1 AND application_name=$2',
        [pid, APP]
      );
      await delay(120);
      const later = observer.current();
      if (later.waiting && later.waitId === snapshot.waitId) {
        assert.equal(later.batches, snapshot.batches);
        assert.ok(later.batches > 0 && later.rows < ROWS);
        assert.deepEqual(state, { state: 'idle in transaction', query: FETCH });
        return later;
      }
    }
    await delay(15);
  }
  throw Error('The paused client did not hold one observed drain wait');
}

async function bodyDigest(response) {
  const hash = createHash('sha256');
  let bytes = 0;
  for await (const chunk of response) {
    hash.update(chunk);
    bytes += chunk.byteLength;
  }
  assert.ok(response.complete, 'HTTP must end with a complete message');
  return { bytes, digest: hash.digest('hex') };
}

test(
  'bounded PostgreSQL export pauses FETCH for real HTTP drain and cleans up',
  { timeout: 55000 },
  async (t) => {
    await withDatabase(async ({ version, admin, pool }) => {
      const baseline = (await pool.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
      const hash = createHash('sha256');
      let bytes = 0;
      for (let id = 1; id <= ROWS; id++) {
        const encoded = encodeRow(id, PAYLOAD);
        hash.update(encoded);
        bytes += Buffer.byteLength(encoded);
      }
      const expected = { bytes, digest: hash.digest('hex') };
      const observer = { requestCount: 0 };
      const server = serveExport(pool, observer);
      let response;
      const newRun = () =>
        new Promise((resolve) => {
          observer.complete = resolve;
        });
      const assertClean = async () => {
        const {
          rows: [state]
        } = await pool.query(
          'SELECT pg_backend_pid() AS pid, (SELECT count(*)::int FROM pg_cursors) AS cursors'
        );
        assert.deepEqual(state, { pid: baseline, cursors: 0 });
      };
      try {
        const listening = once(server, 'listening');
        server.listen(0, '127.0.0.1');
        await listening;
        const url = 'http://127.0.0.1:' + server.address().port + '/shipments.ndjson';

        let done = newRun();
        response = await openResponse(url);
        assert.equal(response.statusCode, 200);
        assert.deepEqual(await bodyDigest(response), expected);
        const normal = await done;
        assert.equal(normal.failure, undefined);
        assert.equal(normal.committed, true);
        await assertClean();

        done = newRun();
        response = await openResponse(url);
        assert.equal(response.statusCode, 200);
        const held = await waitForStableBackpressure(observer, admin, baseline);
        assert.deepEqual(await bodyDigest(response), expected);
        const resumed = await done;
        assert.equal(resumed.failure, undefined);
        assert.equal(resumed.committed, true);
        assert.equal(resumed.rolledBack, false);
        assert.equal(resumed.rows, ROWS);
        assert.equal(resumed.bytes, expected.bytes);
        assert.equal(resumed.batches, Math.ceil(ROWS / BATCH));
        assert.equal(resumed.maxBatch, BATCH);
        assert.ok(resumed.waits >= 1);
        assert.ok(resumed.peakQueued <= HIGH_WATER + BATCH * (4096 + 64) + 1024);
        await assertClean();

        done = newRun();
        response = await openResponse(url);
        assert.equal(response.statusCode, 200);
        await waitForStableBackpressure(observer, admin, baseline);
        response.destroy();
        const aborted = await done;
        assert.equal(aborted.failure, undefined);
        assert.equal(aborted.committed, false);
        assert.equal(aborted.rolledBack, true);
        assert.equal(aborted.discard, false);
        await assertClean();
        assert.equal(observer.requestCount, 3);

        t.diagnostic(
          `PostgreSQL ${version}; ${ROWS} rows / ${expected.bytes} bytes per complete response; ${resumed.batches} fetches with max ${resumed.maxBatch} rows; paused at fetch ${held.batches}; queued peak ${resumed.peakQueued} bytes; SHA256 ${expected.digest}`
        );
      } finally {
        response?.destroy();
        if (server.listening) {
          const closed = once(server, 'close');
          server.close();
          server.closeAllConnections();
          await closed;
        }
      }
    });
  }
);

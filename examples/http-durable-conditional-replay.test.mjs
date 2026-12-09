import { strict as assert } from 'node:assert';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const binary = fileURLToPath(new URL('./http-durable-conditional-replay.mjs', import.meta.url));
const bound = 8000;

async function withFixture(callback) {
  const root = await mkdtemp(join(tmpdir(), 'rest-conditional-'));
  const file = join(root, 'document.sqlite');
  const children = [];
  async function start(mode) {
    const child = fork(binary, mode ? [file, mode] : [file], {
      execArgv: ['--disable-warning=ExperimentalWarning'], stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
    });
    const exit = once(child, 'exit');
    children.push({ child, exit });
    const ready = Promise.race([
      once(child, 'message', { signal: AbortSignal.timeout(bound) }).then(([message]) => message),
      exit.then(([code]) => { throw new Error('fixture exited before listen: ' + code); }),
    ]);
    const { port } = await ready;
    assert.ok(Number.isInteger(port) && port > 0);
    return { url: 'http://127.0.0.1:' + port + '/document', pid: child.pid, exit };
  }
  try {
    await callback(start, file);
  } finally {
    for (const { child, exit } of children.reverse()) {
      if (child.exitCode === null && child.signalCode === null) child.kill();
      await exit;
    }
    await rm(root, { recursive: true, force: true });
  }
}

async function send(endpoint, input = {}, actor = 'demo-a') {
  const headers = { 'x-lab-actor': actor, ...input.headers };
  const response = await fetch(endpoint.url, {
    ...input, headers, signal: AbortSignal.timeout(bound),
  });
  return { status: response.status, etag: response.headers.get('etag'), body: await response.text() };
}
function edit(endpoint, key, match, title, actor) {
  return send(endpoint, {
    method: 'PUT', headers: { 'idempotency-key': key, 'if-match': match, 'content-type': 'application/json' },
    body: JSON.stringify({ title }),
  }, actor);
}
function doc(v, title) {
  return { status: 200, etag: '"v' + v + '"', body: JSON.stringify({ title }) };
}
function receipt(revision, title) {
  return { status: 200, etag: null, body: JSON.stringify({ title, revision }) };
}
function problem(status, code) {
  return { status, etag: null, body: JSON.stringify({ code }) };
}
function stored(file, query) {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    db.exec('PRAGMA busy_timeout=2000');
    return db.prepare(query).get().n;
  } finally {
    db.close();
  }
}

test('real worker exits after commit; restart replays historical bytes despite a later edit',
  { timeout: 20_000 }, async () => withFixture(async (start, file) => {
    const original = await start('exit-after-commit');
    assert.deepEqual(await send(original), doc(1, 'First draft'));
    await assert.rejects(edit(original, 'retry-key', '"v1"', 'Reviewed'), { name: 'TypeError' });
    assert.deepEqual(await original.exit, [71, null]);
    assert.equal(stored(file, 'SELECT count(*) AS n FROM receipt'), 1);
    const restarted = await start();
    assert.notEqual(restarted.pid, original.pid);
    assert.deepEqual(await send(restarted), doc(2, 'Reviewed'));
    assert.deepEqual(await edit(restarted, 'later', '"v2"', 'Published'), receipt(3, 'Published'));
    assert.deepEqual(await edit(restarted, 'retry-key', '"v1"', 'Reviewed'), receipt(2, 'Reviewed'));
    assert.deepEqual(await edit(restarted, 'retry-key', '"v1"', ' Reviewed '), receipt(2, 'Reviewed'));
    assert.deepEqual(await send(restarted), doc(3, 'Published'));
    assert.equal(stored(file, 'SELECT count(*) AS n FROM receipt'), 2);
    assert.deepEqual(await edit(restarted, 'retry-key', '"v1"', 'Other'),
      problem(409, 'key-conflict'));
    assert.deepEqual(await edit(restarted, 'retry-key', '"v3"', 'Reviewed'),
      problem(409, 'key-conflict'));
    assert.deepEqual(await edit(restarted, 'fresh-key', '"v1"', 'Reviewed'),
      problem(412, 'stale-version'));
  }));

test('distinct workers racing with same precondition produce one success and one 412',
  { timeout: 20_000 }, async () => withFixture(async (start, file) => {
    const one = await start(), two = await start();
    assert.notEqual(one.pid, two.pid);
    const a = edit(one, 'alpha', '"v1"', 'Alpha update');
    const b = edit(two, 'beta', '"v1"', 'Beta update');
    const result = await Promise.all([a, b]);
    assert.deepEqual(result.map(value => value.status).sort(), [200, 412]);
    const [good] = result.filter(value => value.status === 200);
    const body = JSON.parse(good.body);
    assert.equal(body.revision, 2);
    assert.equal(good.etag, null);
    assert.deepEqual(await send(two), doc(2, body.title));
    assert.equal(stored(file, 'SELECT count(*) AS n FROM receipt'), 1);
  }));

test('duplicate concurrent intent receives one transition and identical response',
  { timeout: 20_000 }, async () => withFixture(async (start, file) => {
    const one = await start(), two = await start();
    assert.notEqual(one.pid, two.pid);
    const results = await Promise.all([
      edit(one, 'duplicate', '"v1"', 'One edit'),
      edit(two, 'duplicate', '"v1"', 'One edit'),
    ]);
    assert.deepEqual(results, [receipt(2, 'One edit'), receipt(2, 'One edit')]);
    assert.deepEqual(await send(one), doc(2, 'One edit'));
    assert.equal(stored(file, 'SELECT count(*) AS n FROM receipt'), 1);
  }));

test('key scope follows separate fixture actors; no receipt established on bad input',
  { timeout: 20_000 }, async () => withFixture(async (start, file) => {
    const first = await start(), second = await start();
    assert.deepEqual(await send(first, {}, 'not-an-actor'), problem(403, 'fixture-actor-required'));
    assert.deepEqual(await edit(first, 'shared', 'W/"v1"', 'Bad guess'),
      problem(400, 'single-strong-tag-required'));
    assert.deepEqual(await edit(first, 'shared', '"v2"', 'Bad guess'),
      problem(412, 'stale-version'));
    assert.equal(stored(file, 'SELECT count(*) AS n FROM receipt'), 0);
    assert.deepEqual(await edit(first, 'shared', '"v1"', 'Owner A'), receipt(2, 'Owner A'));
    assert.deepEqual(await send(second, {}, 'demo-b'), doc(1, 'First draft'));
    assert.deepEqual(await edit(second, 'shared', '"v1"', 'Owner B', 'demo-b'), receipt(2, 'Owner B'));
    assert.deepEqual(await edit(first, 'shared', '"v1"', 'Owner A'), receipt(2, 'Owner A'));
    assert.equal(stored(file, 'SELECT count(*) AS n FROM receipt'), 2);
  }));

test('injected receipt failure rolls back the CAS and allows same-key success afterward',
  { timeout: 20_000 }, async () => withFixture(async (start, file) => {
    const one = await start(), other = await start();
    const db = new DatabaseSync(file);
    try {
      db.exec("CREATE TRIGGER reject_receipt BEFORE INSERT ON receipt BEGIN SELECT RAISE(ABORT, 'fixture'); END");
      assert.deepEqual(await edit(one, 'atomic', '"v1"', 'One edit'),
        problem(500, 'fixture-operation-failed'));
      assert.deepEqual(await send(other), doc(1, 'First draft'));
      assert.equal(stored(file, 'SELECT count(*) AS n FROM receipt'), 0);
      db.exec('DROP TRIGGER reject_receipt');
      assert.deepEqual(await edit(other, 'atomic', '"v1"', 'One edit'), receipt(2, 'One edit'));
      assert.deepEqual(await edit(one, 'atomic', '"v1"', 'One edit'), receipt(2, 'One edit'));
      assert.equal(stored(file, 'SELECT count(*) AS n FROM receipt'), 1);
    } finally {
      db.close();
    }
  }));

test('capacity exhaustion never applies an unrecorded write and old receipt still replays',
  { timeout: 20_000 }, async () => withFixture(async (start, file) => {
    const api = await start();
    for (let index = 1; index <= 64; index++) {
      const result = await edit(api, 'operation-' + index, '"v' + index + '"', 'Edit ' + index);
      assert.deepEqual(result, receipt(index + 1, 'Edit ' + index));
    }
    assert.deepEqual(await edit(api, 'overflow', '"v65"', 'Untracked update'),
      problem(503, 'receipt-capacity-full'));
    assert.deepEqual(await send(api), doc(65, 'Edit 64'));
    assert.deepEqual(await edit(api, 'operation-1', '"v1"', 'Edit 1'), receipt(2, 'Edit 1'));
    assert.equal(stored(file, 'SELECT count(*) AS n FROM receipt'), 64);
  }));

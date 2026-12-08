import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import { openDurableActivity } from './durable-activity-cursor.mjs';

const moduleUrl = new URL('./durable-activity-cursor.mjs', import.meta.url).href;
const childSource = `
  const {openDurableActivity} = await import(process.argv[1]);
  const fixture = openDurableActivity(process.argv[2]);
  fixture.server.listen(0, '127.0.0.1', () => console.log(fixture.server.address().port));
`;

test('retained filter and keyset survive OS process restart and can expire', {timeout: 15000}, async () => {
  const folder = await mkdtemp(join(tmpdir(), 'training-feed-'));
  const path = join(folder, 'feed.sqlite');
  let child = null;
  let exited;
  const stop = async () => {
    if (!child) return;
    child.kill();
    await exited;
    child = null;
  };
  async function listen() {
    child = spawn(process.execPath, ['--input-type=module', '-e', childSource, moduleUrl, path],
      {stdio: ['ignore', 'pipe', 'inherit']});
    exited = once(child, 'exit');
    const lines = createInterface({input: child.stdout});
    const [port] = await Promise.race([
      once(lines, 'line', {signal: AbortSignal.timeout(5000)}),
      exited.then(([code]) => assert.fail('Child exited before startup: ' + code)),
    ]);
    assert.match(port, /^\d+$/);
    return 'http://127.0.0.1:' + port + '/activity';
  }
  function publish(rows) {
    const fixture = openDurableActivity(path);
    try { return fixture.publish(rows); } finally { fixture.close(); }
  }
  async function get(endpoint, query) {
    const response = await fetch(endpoint + '?' + new URLSearchParams(query),
      {signal: AbortSignal.timeout(3000)});
    return [response.status, await response.json()];
  }
  const row = (id, timestamp = 10, status = 'open') => ({id, timestamp, status});
  try {
    const firstProcess = await listen();
    assert.deepEqual(await get(firstProcess, {filter: 'open'}), [200, {items: [], nextCursor: null}]);
    publish([row(1), row(2), row(3), row(4, 11, 'closed')]);
    const [status, first] = await get(firstProcess, {filter: 'open', limit: '1'});
    assert.equal(status, 200);
    assert.deepEqual(first.items, [row(3)]);
    assert.ok(first.nextCursor);
    publish([row(9, 12)]);
    await stop();
    const secondProcess = await listen();
    const query = {filter: 'open', cursor: first.nextCursor, limit: '2'};
    assert.deepEqual(await get(secondProcess, query), [200, {items: [row(2), row(1)], nextCursor: null}]);
    assert.deepEqual(await get(secondProcess, {...query, filter: 'closed'}),
      [400, {error: 'cursor_filter_mismatch'}]);
    assert.deepEqual(await get(secondProcess, {filter: 'open'}), [200, {items: [row(9, 12)], nextCursor: null}]);

    assert.throws(() => publish(Array.from({length: 1001}, (_, i) => row(i))), RangeError);
    assert.equal((await get(secondProcess, query))[0], 200);
    publish([row(10, 13)]);
    assert.deepEqual(await get(secondProcess, query), [410, {error: 'snapshot_expired', restart: true}]);
  } finally {
    await stop();
    await rm(folder, {recursive: true, force: true});
  }
});

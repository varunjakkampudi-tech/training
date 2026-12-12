import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readDispatchRecords } from './dispatch-stream-decoder.mjs';

const encode = (text) => new TextEncoder().encode(text);
const stream = (...chunks) => new ReadableStream({
  start(controller) {
    for (const chunk of chunks) controller.enqueue(chunk);
    controller.close();
  },
});
const collect = async (body, options) => {
  const results = [];
  for await (const record of readDispatchRecords(body, options)) results.push(record);
  return results;
};

test('UTF-8 and line boundaries are independent of transport chunks', async () => {
  const records = [{ id: 1, label: 'తెలుగు ⚡' }, { id: 2, label: 'ready' }];
  const bytes = encode(records.map(JSON.stringify).join('\n') + '\n');
  for (let at = 0; at <= bytes.length; at += 1) {
    const body = stream(bytes.slice(0, at), bytes.slice(at));
    assert.deepEqual(await collect(body), records, `byte boundary ${at}`);
    assert.equal(body.locked, false);
  }
  assert.deepEqual(await collect(stream(encode('{}\r\n{}\n')), { maxLineUnits: 3 }), [{}, {}]);
});

test('bad records, invalid UTF-8 and an oversized partial line fail explicitly', async () => {
  await assert.rejects(collect(stream(encode('{}'))), /terminator/);
  await assert.rejects(collect(stream(encode('[]\n'))), /must be an object/);
  await assert.rejects(collect(stream(encode('oops\n'))), SyntaxError);
  await assert.rejects(collect(stream(Uint8Array.of(0xc3, 0x28))), TypeError);
  await assert.rejects(collect(stream(encode('{"tag'), encode('":"long"}\n')), { maxLineUnits: 8 }), /too long/);
});

test('consumer stop, read error and invalid options do not retain the reader lock', async () => {
  let cancelled = 0;
  const body = new ReadableStream({
    start(controller) { controller.enqueue(encode('{"id":1}\n')); },
    cancel() { cancelled += 1; },
  });
  for await (const record of readDispatchRecords(body)) {
    assert.equal(record.id, 1);
    break;
  }
  assert.equal(cancelled, 1);
  assert.equal(body.locked, false);
  const broken = new ReadableStream({ start(c) { c.error(new Error('connection reset')); } });
  await assert.rejects(collect(broken), /connection reset/);
  assert.equal(broken.locked, false);
  const invalid = stream();
  await assert.rejects(collect(invalid, { maxLineUnits: 0 }), RangeError);
  assert.equal(invalid.locked, false);
});

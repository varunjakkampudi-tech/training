import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {chromium} from './mui-settings/node_modules/playwright-core/index.mjs';

const workerSource = await readFile(new URL('./worker-buffer-transfer.mjs', import.meta.url));
const fixture = '<!doctype html><html lang="en"><meta charset="utf-8"><title>Worker ownership</title>';

test('cloning preserves the sender while transfer detaches all its aliases', {timeout: 20_000}, async () => {
  const server = createServer((req, res) => {
    if (req.url === '/worker.mjs') {
      return res.writeHead(200, {'content-type':'text/javascript'}).end(workerSource);
    }
    res.writeHead(200, {'content-type':'text/html; charset=utf-8'}).end(fixture);
  });
  let browser;
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    browser = await chromium.launch(process.env.TRAINING_CHROMIUM
      ? {executablePath:process.env.TRAINING_CHROMIUM} : {channel:'chrome'});
    const page = await browser.newPage();
    await page.goto('http://127.0.0.1:' + server.address().port);
    const result = await page.evaluate(async () => {
      const worker = new Worker('/worker.mjs', {type:'module'});
      const roundTrip = async transfer => {
        const values = new Uint8Array([3, 8, 13]);
        const alias = values.subarray(1);
        const reply = new Promise((resolve, reject) => {
          worker.onmessage = ({data}) => resolve(data);
          worker.onerror = reject;
          worker.onmessageerror = reject;
        });
        worker.postMessage({values}, transfer ? [values.buffer] : []);
        const senderImmediately = [values.byteLength, alias.byteLength];
        const {values: returned} = await reply;
        const original = values.byteLength ? Array.from(values) : null;
        return {senderImmediately, original, returned: Array.from(returned)};
      };
      try {
        return {clone: await roundTrip(false), transfer: await roundTrip(true)};
      } finally {
        worker.terminate();
      }
    });
    assert.deepEqual(result, {
      clone: {senderImmediately: [3,2], original: [3,8,13], returned:[4,8,13]},
      transfer: {senderImmediately: [0,0], original: null, returned:[4,8,13]},
    });
  } finally {
    try { await browser?.close(); }
    finally { if (server.listening) await new Promise(resolve => server.close(resolve)); }
  }
});

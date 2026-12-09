import { setImmediate as heartbeat } from 'node:timers/promises';
import { isMainThread, parentPort, threadId, Worker, workerData } from 'node:worker_threads';

const size = 100_000;
function compute(seed) {
  let value = seed;
  for (let i = 0; i < size; i++) value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
  return value;
}

async function sameThread(mode) {
  const events = ['cpu-start'];
  const tick = heartbeat().then(() => events.push('heartbeat'));
  const first = compute(1);
  events.push('first-chunk');
  if (mode === 'microtask') await Promise.resolve();
  if (mode === 'cooperative') await tick;
  const result = compute(first);
  events.push('cpu-done');
  await tick;
  return { mode, events, result, threadId };
}

function runWorker(fault) {
  const worker = new Worker(new URL(import.meta.url), { workerData: { fault } });
  const events = [];
  let firstChunk = false;
  let result;
  let tick;
  let timeout;
  return new Promise((resolve, reject) => {
    timeout = setTimeout(() => reject(new Error('worker protocol timed out')), 5000);
    worker.on('error', reject);
    worker.once('exit', (code) => {
      if (code !== 0 || !result) return reject(new Error('worker exited without a successful result: ' + code));
      resolve({ mode: 'worker', events, ...result });
    });
    worker.on('message', (message) => {
      if (message.kind === 'first-chunk' && !firstChunk) {
        firstChunk = true;
        // Wait for a main-loop turn before allowing the worker to finish.
        events.push('cpu-start', 'first-chunk');
        tick = setImmediate(() => {
          events.push('heartbeat');
          worker.postMessage('continue');
        });
      } else if (message.kind === 'done' && events.at(-1) === 'heartbeat') {
        events.push('cpu-done');
        result = { result: message.result, threadId: message.threadId };
      } else {
        reject(new Error('unexpected worker message'));
      }
    });
  }).finally(async () => {
    clearTimeout(timeout);
    clearImmediate(tick);
    await worker.terminate();
  });
}

export function probe(mode, { fault } = {}) {
  if (mode === 'worker') return runWorker(fault);
  if (['inline', 'microtask', 'cooperative'].includes(mode)) return sameThread(mode);
  throw new RangeError('unknown execution mode');
}

if (!isMainThread) {
  if (workerData.fault === 'error') throw new Error('synthetic worker failure');
  if (workerData.fault !== 'exit') {
    const first = compute(1);
    parentPort.once('message', () => {
      parentPort.postMessage({ kind: 'done', result: compute(first), threadId });
      parentPort.close();
    });
    parentPort.postMessage({ kind: 'first-chunk' });
  }
}

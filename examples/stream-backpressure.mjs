import { Readable, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { setImmediate } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const sourceThreshold = 3;
const sinkThreshold = 2;

// The first write is intentionally parked, not timed. This makes the sample reproducible.
export async function runStreamingLab({ mode = 'complete', count = 80 } = {}) {
  if (!['complete', 'cancel', 'error'].includes(mode) ||
      !Number.isInteger(count) || count < 16 || count > 1000) {
    throw new RangeError('Choose complete, cancel or error, and 16–1000 synthetic records.');
  }
  const abort = new AbortController();
  let firstWriteStarted;
  const firstWrite = new Promise(resolve => { firstWriteStarted = resolve; });
  let first = true;
  let pendingWrite;
  let produced = 0;
  let consumed = 0;
  let checksum = 0;
  let sourceClosed = 0;
  let sinkClosed = 0;

  const source = new Readable({
    objectMode: true,
    highWaterMark: sourceThreshold,
    read() {
      this.push(produced === count ? null : { id: ++produced });
    },
    destroy(error, callback) {
      sourceClosed += 1;
      callback(error);
    },
  });
  const sink = new Writable({
    objectMode: true,
    highWaterMark: sinkThreshold,
    write(record, _encoding, callback) {
      const accept = error => {
        if (!error) {
          consumed += 1;
          checksum += record.id;
        }
        callback(error);
      };
      if (first) {
        first = false;
        pendingWrite = accept;
        firstWriteStarted();
        return;
      }
      accept();
    },
    destroy(error, callback) {
      sinkClosed += 1;
      // The parked write owns no timer, file or socket. Settle its callback
      // as part of releasing the synthetic held write on cancellation.
      if (pendingWrite) {
        const finish = pendingWrite;
        pendingWrite = undefined;
        finish(error);
      }
      callback(error);
    },
  });
  const outcome = pipeline(source, sink, { signal: abort.signal }).then(
    () => ({ status: 'completed' }),
    error => ({ status: error.name === 'AbortError' ? 'cancelled' : 'failed', code: error.code }),
  );

  await firstWrite;
  // Allow Node's queued writes and flow-control notifications to settle while the sink is held.
  await setImmediate();
  const blocked = {
    produced,
    consumed,
    sourceQueued: source.readableLength,
    sinkQueued: sink.writableLength,
    sinkNeedsDrain: sink.writableNeedDrain,
    sourcePaused: source.isPaused(),
  };
  if (mode === 'cancel') {
    abort.abort();
  } else {
    const finish = pendingWrite;
    pendingWrite = undefined;
    const error = mode === 'error'
      ? Object.assign(new Error('synthetic sink failure'), { code: 'SYNTHETIC_SINK' })
      : undefined;
    finish(error);
  }
  return {
    blocked,
    outcome: await outcome,
    produced,
    consumed,
    checksum,
    sourceClosed,
    sinkClosed,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const mode of ['complete', 'cancel', 'error']) {
    console.log(JSON.stringify({ mode, ...await runStreamingLab({ mode }) }));
  }
}

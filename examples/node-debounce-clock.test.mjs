import assert from 'node:assert/strict';
import { test } from 'node:test';

function batchActivity(flush, quietMs) {
  let pending;
  let count = 0;
  return {
    record() {
      count += 1;
      clearTimeout(pending);
      pending = setTimeout(() => {
        const batch = count;
        count = 0;
        pending = undefined;
        flush(batch);
      }, quietMs);
    },
    cancel() {
      clearTimeout(pending);
      pending = undefined;
      count = 0;
    },
  };
}

test('each arrival resets the quiet window; later batches start empty', ({ mock }) => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  mock.timers.setTime(0);
  const emitted = [];
  const activity = batchActivity(count => emitted.push([Date.now(), count]), 50);
  activity.record();
  mock.timers.tick(30);
  activity.record();
  mock.timers.tick(19);
  assert.deepEqual(emitted, []);
  mock.timers.tick(1); // first arrival would have fired here
  assert.deepEqual(emitted, []);
  mock.timers.tick(29);
  assert.deepEqual(emitted, []);
  mock.timers.tick(1);
  assert.deepEqual(emitted, [[80, 2]]);
  activity.record();
  mock.timers.tick(50);
  assert.deepEqual(emitted, [[80, 2], [130, 1]]);
});

test('cancel discards pending work and the next batch starts empty', ({ mock }) => {
  mock.timers.enable({ apis: ['setTimeout'] });
  const emitted = [];
  const activity = batchActivity(count => emitted.push(count), 50);
  activity.record();
  mock.timers.tick(25);
  activity.cancel();
  activity.cancel();
  mock.timers.tick(50);
  assert.deepEqual(emitted, []);
  activity.record();
  mock.timers.tick(50);
  assert.deepEqual(emitted, [1]);
});

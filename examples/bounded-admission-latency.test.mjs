import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareAdmissionLatency } from './bounded-admission-latency.mjs';

function validDistribution(metric, count) {
  assert.ok(metric);
  assert.equal(metric.count, count);
  const values = [metric.min, metric.p50, metric.p95, metric.p99];
  assert.ok(values.every((value, index) => Number.isFinite(value) && value >= 0 &&
    (index === 0 || value >= values[index - 1])));
}

test('fixed real HTTP burst trades four rejections for four queued successes',
    { timeout: 15_000 }, async () => {
  const [failFast, queue] = await compareAdmissionLatency();
  assert.deepEqual(failFast.workload, queue.workload);
  assert.deepEqual([failFast.initial200.count, queue.initial200.count], [2, 2]);
  assert.deepEqual([failFast.burst200.count, failFast.burst503.count], [0, 10]);
  assert.deepEqual([queue.burst200.count, queue.burst503.count], [4, 6]);
  assert.deepEqual([failFast.peak, queue.peak], [
    { active: 2, waiting: 0 }, { active: 2, waiting: 4 },
  ]);
  assert.equal(failFast.burst200.endToEndMs, null);
  assert.equal(failFast.burst503.allWithoutWork, true);
  assert.equal(queue.burst503.allWithoutWork, true);
  assert.equal(queue.burst200.allStartedAfterGate, true);
  assert.equal(queue.burst200.durationsOrdered, true);
  for (const sample of [queue.burst200.clientToWorkStartMs, queue.burst200.handlerMs,
    queue.burst200.endToEndMs]) validDistribution(sample, 4);
  validDistribution(failFast.burst503.endToEndMs, 10);
  validDistribution(queue.burst503.endToEndMs, 6);
  // Compare with the fixture's intended hold, never with machine-specific p95 timings.
  assert.ok(queue.burst200.clientToWorkStartMs.min >= queue.workload.holdAfterAdmissionMs - 1);
});

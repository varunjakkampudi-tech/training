import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('./node-event-loop-utilization.mjs', import.meta.url));
function sample(mode) {
  const result = JSON.parse(execFileSync(process.execPath, [cli, mode], {
    encoding: 'utf8',
    timeout: 5000,
  }));
  assert.equal(result.mode, mode);
  assert.ok(result.elapsedMs >= 200, 'both paths should wait for roughly the same interval');
  assert.ok(result.processCpuMs >= 0 && Number.isFinite(result.processCpuMs));
  assert.ok(result.eventLoopUtilization >= 0 && result.eventLoopUtilization <= 1);
  return result;
}

test('a synchronous wait occupies the event loop without requiring a CPU spin', () => {
  const blocking = sample('blocking');
  const yielding = sample('yielding');
  assert.ok(blocking.eventLoopUtilization > 0.8);
  assert.ok(blocking.eventLoopUtilization - yielding.eventLoopUtilization > 0.5);
  assert.ok(blocking.processCpuMs < blocking.elapsedMs / 2);
});

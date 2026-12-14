import { performance } from 'node:perf_hooks';
import { setTimeout as delay } from 'node:timers/promises';

const mode = process.argv[2];
if (mode !== 'blocking' && mode !== 'yielding') {
  console.error('Usage: node examples/node-event-loop-utilization.mjs blocking|yielding');
  process.exitCode = 2;
} else {
  // Bootstrap must finish before taking the first main-thread ELU sample.
  await delay(0);
  const elapsedStart = performance.now();
  const cpuStart = process.cpuUsage();
  const eluStart = performance.eventLoopUtilization();

  if (mode === 'blocking') {
    const cell = new Int32Array(new SharedArrayBuffer(4));
    Atomics.wait(cell, 0, 0, 250);
  } else {
    await delay(250);
  }

  const { utilization } = performance.eventLoopUtilization(eluStart);
  const { user, system } = process.cpuUsage(cpuStart);
  console.log(JSON.stringify({
    mode,
    elapsedMs: performance.now() - elapsedStart,
    processCpuMs: (user + system) / 1000,
    eventLoopUtilization: utilization,
  }));
}

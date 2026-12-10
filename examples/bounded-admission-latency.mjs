/** Local-only fixed workload: compare no queue with four waiters; not a load generator. */
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { startAdmission } from './bounded-service-admission.mjs';

const WORKERS = 2;
const BURST = 10;
const HOLD_MS = 45;
const SERVICE_MS = 15;

// Nearest rank reports an observed sample, not an interpolated estimate.
function distribution(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = fraction => sorted[Math.ceil(fraction * sorted.length) - 1];
  return { count: sorted.length, min: sorted[0], p50: rank(.50), p95: rank(.95), p99: rank(.99) };
}

async function until(label, condition) {
  const expires = performance.now() + 2500;
  while (performance.now() < expires) {
    if (condition()) return;
    await delay(5);
  }
  throw new Error('Missing workload phase: ' + label);
}

async function run(waiting) {
  const jobs = new Map();
  const pending = [];
  let release;
  const gate = new Promise(resolveGate => { release = resolveGate; });
  let releasedAt;
  const lab = await startAdmission({
    workers: WORKERS, waiting,
    async work(id) {
      const job = jobs.get(id);
      job.started = performance.now();
      if (job.cohort === 'occupy') await gate;
      await delay(SERVICE_MS);
      job.finished = performance.now();
      return 'completed';
    },
  });

  function offer(id, cohort) {
    const job = { cohort, issued: performance.now() };
    jobs.set(id, job);
    const observed = (async () => {
      const response = await fetch(lab.url + '/work/' + id, { signal: AbortSignal.timeout(5000) });
      const body = await response.json();
      job.ended = performance.now();
      job.status = response.status;
      if (response.status === 200 && body.id === id && body.result === 'completed') return;
      if (response.status === 503 && body.code === 'admission-full') return;
      throw new Error('Unexpected HTTP response for ' + id + ': ' + response.status);
    })();
    pending.push(observed);
    // Prevent unhandled rejections while admission phases are still being observed.
    observed.catch(() => {});
  }

  try {
    for (let i = 0; i < WORKERS; i++) offer('seed' + i, 'occupy');
    await until('both workers actually started', () =>
      jobs.size === WORKERS && [...jobs.values()].every(job => job.started !== undefined));
    for (let i = 0; i < BURST; i++) offer('burst' + i, 'burst');
    await until('all headers admitted or rejected', () => {
      const { admitted, rejected } = lab.snapshot();
      return admitted + rejected === WORKERS + BURST;
    });
    await delay(HOLD_MS);
    releasedAt = performance.now();
    release();
    await Promise.all(pending);
    const occupied = [...jobs.values()].filter(job => job.cohort === 'occupy');
    const outcomes = [...jobs.values()].filter(job => job.cohort === 'burst');
    const served = outcomes.filter(job => job.status === 200);
    const rejected = outcomes.filter(job => job.status === 503);
    const times = group => distribution(group.map(job => job.ended - job.issued));
    return {
      waiting,
      workload: { workers: WORKERS, offeredAfterOccupancy: BURST,
        holdAfterAdmissionMs: HOLD_MS, simulatedWorkDelayMs: SERVICE_MS },
      initial200: { count: occupied.filter(job => job.status === 200).length },
      burst200: {
        count: served.length,
        clientToWorkStartMs: distribution(served.map(job => job.started - job.issued)),
        handlerMs: distribution(served.map(job => job.finished - job.started)),
        endToEndMs: times(served),
        allStartedAfterGate: served.length ? served.every(job => job.started >= releasedAt) : null,
        durationsOrdered: served.length ? served.every(job =>
          job.issued <= job.started && job.started <= job.finished && job.finished <= job.ended) : null,
      },
      burst503: {
        count: rejected.length, endToEndMs: times(rejected),
        allWithoutWork: rejected.every(job => job.started === undefined),
      },
      peak: { active: lab.snapshot().peakActive, waiting: lab.snapshot().peakWaiting },
    };
  } finally {
    release();
    await lab.close();
    await Promise.allSettled(pending);
  }
}

export async function compareAdmissionLatency() {
  return [await run(0), await run(4)];
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  console.log(JSON.stringify(await compareAdmissionLatency(), null, 2));
}

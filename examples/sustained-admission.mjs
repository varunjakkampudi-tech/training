/** Finite synthetic lab; always starts its own loopback server. */
import { pathToFileURL } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';
import { startAdmission } from './bounded-service-admission.mjs';

const workers = 2;
const workMs = 50;
const exampleBudgetMs = 90;
const maxOutstanding = 12;
const phases = [
  { name: 'baseline', count: 6, intervalMs: 80 },
  { name: 'pressure', count: 36, intervalMs: 15 },
  { name: 'recovery', count: 6, intervalMs: 80 },
];

function describe(values) {
  if (!values.length) return null;
  const sorted = values.toSorted((a, b) => a - b);
  return { p50: sorted[Math.ceil(sorted.length * 0.5) - 1],
    p95: sorted[Math.ceil(sorted.length * 0.95) - 1] };
}

function summarize(readings) {
  const successes = readings.filter((sample) => sample.status === 200);
  const submissions = readings.filter((sample) => sample.issued !== undefined);
  const replyTimes = successes.map((sample) => sample.finished - sample.issued);
  const rejections = readings.filter((sample) => sample.status === 503);
  return {
    offered: readings.length,
    sent: submissions.length,
    observedIssueRatePerSecond: submissions.length > 1
      ? 1000 * (submissions.length - 1) / (submissions.at(-1).issued - submissions[0].issued)
      : null,
    skippedLate: readings.filter((sample) => sample.skipped === 'late').length,
    skippedClientCap: readings.filter((sample) => sample.skipped === 'client-cap').length,
    lagMs: describe(readings.map((sample) => sample.lagMs)),
    successful: {
      count: successes.length,
      withinExampleBudget: replyTimes.filter((elapsed) => elapsed <= exampleBudgetMs).length,
      endToEndMs: describe(replyTimes),
      clientToStartMs: describe(successes.map((sample) => sample.started - sample.issued)),
    },
    rejected: {
      count: rejections.length,
      endToEndMs: describe(rejections.map((sample) => sample.finished - sample.issued)),
      workStarts: rejections.filter((sample) => sample.started !== undefined).length,
    },
  };
}

async function runProfile(waiting) {
  const starts = new Map();
  const admission = await startAdmission({
    workers,
    waiting,
    work: async (id) => {
      starts.set(id, performance.now());
      await wait(workMs);
      return 'ok';
    },
  });
  const samples = [];
  const pending = new Set();
  let peakOutstanding = 0;
  const openLoopStart = performance.now() + 30;
  let offset = 0;
  try {
    for (const phase of phases) {
      for (let index = 0; index < phase.count; index++) {
        const due = openLoopStart + offset;
        offset += phase.intervalMs;
        const remaining = due - performance.now();
        if (remaining > 0) await wait(Math.ceil(remaining));
        const issued = performance.now();
        const sample = { id: `s${samples.length}`, phase: phase.name, lagMs: issued - due };
        samples.push(sample);
        if (sample.lagMs >= phase.intervalMs) {
          sample.skipped = 'late'; // Do not turn late scheduled starts into a new burst.
          continue;
        }
        if (pending.size >= maxOutstanding) {
          sample.skipped = 'client-cap';
          continue;
        }
        sample.issued = issued;
        const task = (async () => {
          try {
            const response = await fetch(`${admission.url}/work/${sample.id}`, {
              signal: AbortSignal.timeout(3000), redirect: 'error',
            });
            const body = await response.json();
            sample.finished = performance.now();
            sample.status = response.status;
            sample.started = starts.get(sample.id);
            if (response.status === 200 && body.id === sample.id && body.result === 'ok' &&
                sample.started !== undefined) return;
            if (response.status === 503 && body.code === 'admission-full') return;
            sample.error = 'Unexpected fixture response';
          } catch (error) {
            sample.error = error.message;
          }
        })();
        pending.add(task);
        peakOutstanding = Math.max(peakOutstanding, pending.size);
        void task.then(() => pending.delete(task));
      }
    }
    await Promise.all(pending);
    const failures = samples.filter((sample) => sample.error);
    if (failures.length) throw new Error(`Fixture request failed: ${failures[0].error}`);
    return {
      waiting,
      workers,
      workMs,
      exampleBudgetMs,
      maxOutstanding,
      peakOutstanding,
      plannedPhases: phases.map((phase) => ({ ...phase })),
      phases: Object.fromEntries(phases.map(({ name }) =>
        [name, summarize(samples.filter((sample) => sample.phase === name))])),
      server: admission.snapshot(),
    };
  } finally {
    await admission.close();
    await Promise.all(pending);
  }
}

export async function compareSustainedAdmission() {
  return [await runProfile(0), await runProfile(4)];
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  console.log(JSON.stringify(await compareSustainedAdmission(), null, 2));
}

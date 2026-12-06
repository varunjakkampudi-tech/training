import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import { runArtifactLab } from './release-artifact-lab.mjs';
import { decideRetry } from './http-retry-policy.mjs';

export async function runIncident(mode) {
  if (!['rollback', 'schema-block'].includes(mode)) throw new RangeError('Choose rollback or schema-block.');
  const started = performance.now();
  const timeline = [];
  let policy = null;
  let firstFailureMs = null;
  let restoredMs = null;
  const release = await runArtifactLab(mode, {
    onProbe(probe) {
      const elapsedMs = Math.round(performance.now() - started);
      timeline.push({ ...probe, elapsedMs });
      if (probe.check === 'candidate-production' && probe.status === 503) {
        firstFailureMs = elapsedMs;
        // These values are fixed inputs to the policy exercise, not measured network deadlines.
        const input = { status: probe.status, retryAfter: probe.retryAfter, attempt: 1,
          maxAttempts: 2, remainingMs: 1500, wallClockMs: 0, jitter: 0 };
        policy = {
          GET: decideRetry({ ...input, method: 'GET' }),
          POST: decideRetry({ ...input, method: 'POST' }),
          shortBudgetGET: decideRetry({ ...input, method: 'GET', remainingMs: 500 }),
        };
      }
      if (probe.check === 'restored' && probe.status === 200) restoredMs = elapsedMs;
    },
  });
  return {
    scope: 'local-tested',
    mode,
    timeline,
    policy,
    decision: release.outcome,
    schema: release.schema,
    previous: release.previous,
    candidate: release.candidate,
    current: release.current,
    observedRestoreMs: restoredMs === null ? null : restoredMs - firstFailureMs,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(await runIncident(process.argv[2] ?? 'rollback'), null, 2));
}

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runIncident } from './release-incident-capstone.mjs';

test('observed HTTP failure drives client decisions; rollback restores the exact digest', async () => {
  const proof = await runIncident('rollback');
  assert.equal(proof.scope, 'local-tested');
  assert.deepEqual(proof.timeline.map(({ check, status, digest }) => [check, status, digest]), [
    ['baseline', 200, proof.previous],
    ['candidate-staging', 200, proof.candidate],
    ['candidate-production', 503, proof.candidate],
    ['restored', 200, proof.previous],
  ]);
  assert.equal(proof.timeline[2].retryAfter, '1');
  assert.deepEqual(proof.policy, {
    GET: { action: 'retry', delayMs: 1000 },
    POST: { action: 'stop', reason: 'request is not safe to replay' },
    shortBudgetGET: { action: 'stop', reason: 'not enough time for another attempt' },
  });
  assert.equal(proof.decision, 'rolled-back');
  assert.equal(proof.current, proof.previous);
  assert.equal(proof.observedRestoreMs, proof.timeline[3].elapsedMs - proof.timeline[2].elapsedMs);
  assert.ok(proof.observedRestoreMs >= 0);
});

test('a schema block preserves the candidate pointer and records no recovery', async () => {
  const proof = await runIncident('schema-block');
  assert.equal(proof.timeline.at(-1).check, 'candidate-production');
  assert.equal(proof.timeline.at(-1).status, 503);
  assert.equal(proof.timeline.length, 3);
  assert.equal(proof.policy.GET.action, 'retry');
  assert.equal(proof.decision, 'recovery-required');
  assert.equal(proof.current, proof.candidate);
  assert.equal(proof.schema, 2);
  assert.equal(proof.observedRestoreMs, null);
});

test('unsupported capstone mode rejects before starting the lab', async () => {
  await assert.rejects(runIncident('healthy'), RangeError);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runRolloutLab } from './http-rollout-lab.mjs';

test('live process cannot take traffic when its readiness probe fails', async () => {
  const result = await runRolloutLab();
  assert.deepEqual(result.before, { status: 200, revision: 'stable', ticket: 'demo' });
  assert.deepEqual(result.alive, { status: 200, revision: 'candidate' });
  assert.deepEqual(result.unhealthy, { status: 503, revision: 'candidate', error: 'dependency not ready' });
  assert.deepEqual(result.afterRejection, result.before);
});

test('promotion needs readiness and smoke, and rollback restores the known-good response', async () => {
  const result = await runRolloutLab();
  assert.deepEqual(result.recoveredReadiness, { status: 200, revision: 'candidate' });
  assert.deepEqual(result.failedSmoke, { status: 404, revision: 'candidate', error: 'ticket not found' });
  assert.deepEqual(result.afterSmokeRejection, result.before);
  assert.deepEqual(result.candidateSmoke, { status: 200, revision: 'candidate', ticket: 'demo' });
  assert.deepEqual(result.afterPromotion, result.candidateSmoke);
  assert.deepEqual(result.afterRegression,
    { status: 503, revision: 'candidate', error: 'dependency not ready' });
  assert.deepEqual(result.afterRollback, result.before);
});

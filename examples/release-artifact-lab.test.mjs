import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runArtifactLab } from './release-artifact-lab.mjs';

test('tampered bytes cannot stage or replace the current digest', async () => {
  const proof = await runArtifactLab('tampered');
  assert.equal(proof.outcome, 'digest-rejected');
  assert.equal(proof.staging, null);
  assert.equal(proof.current, proof.previous);
});

test('a real staging HTTP 503 leaves the previous digest active', async () => {
  const proof = await runArtifactLab('staging-fail');
  assert.equal(proof.outcome, 'staging-rejected');
  assert.equal(proof.staging, 503);
  assert.equal(proof.production, null);
  assert.equal(proof.current, proof.previous);
});

test('promotion retains the staged digest and passes real HTTP smoke', async () => {
  const proof = await runArtifactLab('healthy');
  assert.equal(proof.outcome, 'promoted');
  assert.equal(proof.staging, 200);
  assert.equal(proof.production, 200);
  assert.equal(proof.current, proof.candidate);
  assert.notEqual(proof.current, proof.previous);
});

test('production HTTP 503 restores exact previous bytes and the next probe succeeds', async () => {
  const proof = await runArtifactLab('rollback');
  assert.equal(proof.outcome, 'rolled-back');
  assert.equal(proof.staging, 200);
  assert.equal(proof.production, 503);
  assert.equal(proof.restored, 200);
  assert.equal(proof.current, proof.previous);
});

test('schema incompatibility forbids reactivating the previous artifact', async () => {
  const proof = await runArtifactLab('schema-block');
  assert.equal(proof.outcome, 'recovery-required');
  assert.equal(proof.production, 503);
  assert.equal(proof.restored, null);
  assert.equal(proof.current, proof.candidate);
  assert.equal(proof.schema, 2);
});

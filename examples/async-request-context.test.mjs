import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { replay } from './async-request-context.mjs';

test('interleaved async work keeps its ID, but an unbound external drain loses both IDs', async () => {
  const events = await replay({ bridge: false });
  assert.deepEqual(events, [
    { phase: 'enqueued', job: 'ALPHA', requestId: 'sample-A' },
    { phase: 'enqueued', job: 'BETA', requestId: 'sample-B' },
    { phase: 'outside-before', job: null, requestId: null },
    { phase: 'drained', job: 'BETA', requestId: null },
    { phase: 'drained', job: 'ALPHA', requestId: null },
    { phase: 'outside-after', job: null, requestId: null },
  ]);
});

test('the runnable lab preserves each request ID through reverse order and restores outside scope', () => {
  const entry = fileURLToPath(new URL('./async-request-context.mjs', import.meta.url));
  const { bound } = JSON.parse(execFileSync(process.execPath, [entry], { encoding: 'utf8', timeout: 5000 }));
  assert.deepEqual(bound.map(({ phase, job, requestId }) => [phase, job, requestId]), [
    ['enqueued', 'ALPHA', 'sample-A'],
    ['enqueued', 'BETA', 'sample-B'],
    ['outside-before', null, null],
    ['drained', 'BETA', 'sample-B'],
    ['drained', 'ALPHA', 'sample-A'],
    ['outside-after', null, null],
  ]);
});

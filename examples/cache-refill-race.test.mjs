import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { replay } from './cache-refill-race.mjs';

test('the learner command exposes the stale refill and prevents it in the guarded version', () => {
  const entry = fileURLToPath(new URL('./cache-refill-race.mjs', import.meta.url));
  const result = JSON.parse(execFileSync(process.execPath, [entry], {
    encoding: 'utf8', timeout: 5000,
  }));
  assert.deepEqual(result.deleteOnly, {
    earlierRevision: 1, currentRevision: 3, cacheAfterEarlier: 1,
    firstLaterRevision: 1, secondLaterRevision: 1, sourceReads: 1, droppedRefills: 0,
  });
  assert.deepEqual(result.generationGuard, {
    earlierRevision: 1, currentRevision: 3, cacheAfterEarlier: null,
    firstLaterRevision: 3, secondLaterRevision: 3, sourceReads: 2, droppedRefills: 1,
  });
});

test('a refill remains cacheable when no invalidation happened during the read', async () => {
  assert.deepEqual(await replay({ updates: [] }), {
    earlierRevision: 1, currentRevision: 1, cacheAfterEarlier: 1,
    firstLaterRevision: 1, secondLaterRevision: 1, sourceReads: 1, droppedRefills: 0,
  });
});

test('a single invalidation is sufficient to prevent the old read from refilling', async () => {
  assert.deepEqual(await replay({ updates: ['new rate'] }), {
    earlierRevision: 1, currentRevision: 2, cacheAfterEarlier: null,
    firstLaterRevision: 2, secondLaterRevision: 2, sourceReads: 2, droppedRefills: 1,
  });
});

// Deterministic single-process cache-aside race; no Redis or network required.
import { pathToFileURL } from 'node:url';

function pause() {
  let release;
  const entered = new Promise(resolve => { release = resolve; });
  return { entered, release };
}

export async function replay({ guardRefills = true, updates = ['€12', '€14'] } = {}) {
  let row = Object.freeze({ revision: 1, label: '€10' });
  let cached;
  let generation = 0;
  let droppedRefills = 0;
  let sourceReads = 0;
  const snapshotTaken = pause();
  const resumeRead = pause();

  function write(label) {
    // This exercise assumes one coordinator: update and invalidate without yielding.
    row = Object.freeze({ revision: row.revision + 1, label });
    generation += 1;
    cached = undefined;
  }

  async function read(afterSnapshot = () => {}) {
    if (cached) return cached;
    const observedGeneration = generation;
    const snapshot = row;
    sourceReads += 1;
    await afterSnapshot(snapshot);
    // Separate "what the in-flight request may return" from "what it may publish".
    if (!guardRefills || observedGeneration === generation) cached = snapshot;
    else droppedRefills += 1;
    return snapshot;
  }

  const earlier = read(async () => {
    snapshotTaken.release();
    await resumeRead.entered;
  });
  await snapshotTaken.entered;
  try {
    for (const label of updates) write(label);
  } finally {
    resumeRead.release();
  }
  const earlierRevision = (await earlier).revision;
  const cacheAfterEarlier = cached?.revision ?? null;
  const firstLaterRevision = (await read()).revision;
  const secondLaterRevision = (await read()).revision;
  return {
    earlierRevision, currentRevision: row.revision, cacheAfterEarlier,
    firstLaterRevision, secondLaterRevision, sourceReads, droppedRefills,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify({
    deleteOnly: await replay({ guardRefills: false }),
    generationGuard: await replay(),
  }, null, 2));
}

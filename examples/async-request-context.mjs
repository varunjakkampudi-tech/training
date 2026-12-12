import { AsyncLocalStorage, AsyncResource } from 'node:async_hooks';
import { pathToFileURL } from 'node:url';

export async function replay({ bridge = true } = {}) {
  const storage = new AsyncLocalStorage();
  const callbacks = [];
  const events = [];
  const record = (phase, job) => {
    events.push({ phase, job, requestId: storage.getStore()?.requestId ?? null });
  };

  function enqueue(job) {
    const callback = () => record('drained', job);
    if (!bridge) {
      callbacks.push(callback);
      return;
    }
    const resource = new AsyncResource('training:callback');
    callbacks.push(() => {
      try {
        resource.runInAsyncScope(callback);
      } finally {
        resource.emitDestroy();
      }
    });
  }

  async function request(requestId, job) {
    return storage.run(Object.freeze({ requestId }), async () => {
      await Promise.resolve();
      record('enqueued', job);
      enqueue(job);
    });
  }

  await Promise.all([request('sample-A', 'ALPHA'), request('sample-B', 'BETA')]);
  // Simulate a scheduler that did not originate in either request.
  record('outside-before', null);
  for (const callback of callbacks.reverse()) callback();
  record('outside-after', null);
  return events;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify({ unbound: await replay({ bridge: false }), bound: await replay() }, null, 2));
}

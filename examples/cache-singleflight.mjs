/**
 * Process-local request coalescing. Each key includes the tenant boundary and
 * representation. Always give real origin I/O its own finite deadline.
 */
export function createSingleFlight() {
  const inFlight = new Map();

  return function load(key, factory, { signal } = {}) {
    if (signal?.aborted) return Promise.reject(signal.reason);

    let shared = inFlight.get(key);
    if (!shared) {
      shared = Promise.resolve()
        .then(factory)
        .finally(() => inFlight.delete(key));
      inFlight.set(key, shared);
    }
    if (!signal) return shared;

    // Stop waiting for this caller, not for unrelated callers on the same key.
    return new Promise((resolve, reject) => {
      const abort = () => {
        signal.removeEventListener('abort', abort);
        reject(signal.reason);
      };
      signal.addEventListener('abort', abort, { once: true });
      shared.then(
        (value) => {
          signal.removeEventListener('abort', abort);
          resolve(value);
        },
        (error) => {
          signal.removeEventListener('abort', abort);
          reject(error);
        },
      );
    });
  };
}

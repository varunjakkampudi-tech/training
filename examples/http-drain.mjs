/**
 * A one-shot drain for an already-listening Node.js 22+ HTTP/1.1 server.
 * The optional AbortSignal is a socket-drain deadline, not a hard process deadline.
 */
export function createHttpDrain(server, closeResources) {
  let draining = false;
  let result;

  async function drain(deadline) {
    draining = true;
    let forced = false;
    await new Promise((resolve, reject) => {
      const force = () => {
        forced = true;
        server.closeAllConnections();
      };
      server.close((error) => {
        deadline?.removeEventListener('abort', force);
        if (error) reject(error);
        else resolve();
      });
      // Close the listener first, so no new connection races the force sweep.
      if (deadline?.aborted) force();
      else deadline?.addEventListener('abort', force, { once: true });
    });

    // Socket shutdown is complete; only now close resources used by requests.
    await closeResources();
    return { forced };
  }

  return {
    isDraining: () => draining,
    stop: (deadline) => (result ??= drain(deadline)),
  };
}

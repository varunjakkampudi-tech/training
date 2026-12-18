// Node.js capstone: bounded concurrency + timeout + retry core.
// The pattern behind safe fan-out to databases and HTTP APIs.

export async function mapLimit(items, limit, worker) {
  // Reject an unusable limit instead of silently running zero workers:
  // limit 0 / negative / NaN would otherwise resolve with an array of
  // holes, looking like success while no item was ever processed.
  if (!Number.isSafeInteger(limit) || limit < 1) {
    throw new RangeError("limit must be a positive integer");
  }
  if (!Array.isArray(items)) throw new TypeError("items must be an array");
  if (typeof worker !== "function") throw new TypeError("worker must be a function");
  const results = new Array(items.length);
  let next = 0;
  async function run() {
    while (next < items.length) {
      const index = next++;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}

// withTimeout(task, ms, label)
//
// `task` must be a function, not an already-started promise: a promise
// cannot be cancelled, so racing one against a timer only stops *waiting*
// while the underlying work keeps running. Instead the task receives an
// AbortSignal -- task(signal) -- and must propagate it to whatever it calls
// (fetch(url, { signal }), a database driver option, or its own abort
// listener that cleans up). Cancellation is cooperative: work that ignores
// the signal cannot be forcibly stopped, but withTimeout still rejects at
// the deadline and never delivers that work's late result.
const MAX_TIMEOUT_MS = 2_147_483_647; // larger values overflow Node timers

export async function withTimeout(task, ms, label = "operation") {
  if (typeof task !== "function") {
    throw new TypeError(
      "withTimeout requires a task function (signal) => Promise; " +
        "a pre-started promise cannot be cancelled",
    );
  }
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms < 0 || ms > MAX_TIMEOUT_MS) {
    throw new RangeError(`timeout must be a finite number of milliseconds between 0 and ${MAX_TIMEOUT_MS}`);
  }
  const controller = new AbortController();
  const timeoutError = new Error(`${label} timed out after ${ms}ms`);
  let timedOut = false;
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort(timeoutError); // propagate cancellation to the task
      reject(timeoutError);
    }, ms);
  });
  try {
    const value = await Promise.race([Promise.resolve(task(controller.signal)), deadline]);
    // A task that settles inside its own abort listener must not beat the
    // deadline it just missed.
    if (timedOut) throw timeoutError;
    return value;
  } catch (error) {
    // Surface the timeout itself, not the AbortError a cooperative task
    // rejects with when the signal fires.
    if (timedOut) throw timeoutError;
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export async function retry(fn, { attempts = 3, baseMs = 10 } = {}) {
  if (typeof fn !== "function") throw new TypeError("fn must be a function");
  if (!Number.isSafeInteger(attempts) || attempts < 1) {
    throw new RangeError("attempts must be a positive integer");
  }
  if (typeof baseMs !== "number" || !Number.isFinite(baseMs) || baseMs < 0) {
    throw new RangeError("baseMs must be a finite non-negative number");
  }
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await fn(attempt);
    } catch (error) {
      lastError = error;
      if (attempt < attempts) await new Promise((r) => setTimeout(r, baseMs * 2 ** (attempt - 1)));
    }
  }
  throw lastError;
}

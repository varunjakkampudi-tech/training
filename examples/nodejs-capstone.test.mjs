import assert from "node:assert/strict";
import test from "node:test";
import { mapLimit, retry, withTimeout } from "./nodejs-capstone/concurrency.mjs";

test("mapLimit bounds concurrency and preserves order", async () => {
  let active = 0, peak = 0;
  const out = await mapLimit([1, 2, 3, 4, 5], 2, async (n) => {
    active++; peak = Math.max(peak, active);
    await new Promise((r) => setTimeout(r, 5));
    active--; return n * 10;
  });
  assert.deepEqual(out, [10, 20, 30, 40, 50]);
  assert.equal(peak, 2);
});

test("mapLimit rejects zero and invalid limits without running work", async () => {
  for (const limit of [0, -1, 1.5, NaN, Infinity, "2", null, undefined]) {
    let calls = 0;
    await assert.rejects(
      mapLimit([1, 2, 3], limit, async (n) => { calls++; return n; }),
      RangeError,
      `limit=${String(limit)}`,
    );
    assert.equal(calls, 0, `limit=${String(limit)} ran work`);
  }
  // An invalid limit is rejected even when there is nothing to do, and a
  // valid limit over no items is simply an empty result.
  await assert.rejects(mapLimit([], 0, async (n) => n), RangeError);
  assert.deepEqual(await mapLimit([], 1, async (n) => n), []);
});

test("withTimeout resolves fast work and does not abort it", async () => {
  let seenSignal;
  const value = await withTimeout(async (signal) => {
    seenSignal = signal;
    return "done";
  }, 1000, "db");
  assert.equal(value, "done");
  assert.equal(seenSignal.aborted, false);
});

test("withTimeout actually cancels via AbortSignal propagation", async () => {
  let seenSignal;
  let cleanedUp = false;
  const task = (signal) => new Promise((_, reject) => {
    seenSignal = signal;
    const timer = setTimeout(() => reject(new Error("should have been cancelled")), 1000);
    signal.addEventListener("abort", () => {
      clearTimeout(timer); // cooperative cleanup of the underlying work
      cleanedUp = true;
      reject(signal.reason);
    }, { once: true });
  });
  await assert.rejects(withTimeout(task, 5, "db"), /db timed out after 5ms/);
  assert.equal(seenSignal.aborted, true);
  assert.match(seenSignal.reason.message, /db timed out after 5ms/);
  assert.equal(cleanedUp, true);
});

test("withTimeout rejects at the deadline even if work ignores the signal", async () => {
  let resolveLate;
  const ignoring = () => new Promise((resolve) => { resolveLate = () => resolve("late"); });
  await assert.rejects(withTimeout(ignoring, 5, "db"), /db timed out/);
  resolveLate(); // late settlement is discarded, not delivered or unhandled
  await new Promise((r) => setImmediate(r));
});

test("withTimeout rejects a pre-started promise and invalid deadlines", async () => {
  // A promise is already running and cannot be cancelled, so it is refused
  // instead of pretending a timer race cancels it.
  await assert.rejects(withTimeout(Promise.resolve("x"), 5, "db"), TypeError);
  for (const ms of [-1, NaN, Infinity, "5", 2_147_483_648]) {
    let started = false;
    await assert.rejects(
      withTimeout(async () => { started = true; }, ms, "db"),
      RangeError,
      `ms=${String(ms)}`,
    );
    assert.equal(started, false, `ms=${String(ms)} started work`);
  }
});

test("withTimeout propagates the task's own error before the deadline", async () => {
  await assert.rejects(
    withTimeout(async () => { throw new Error("connection refused"); }, 1000, "db"),
    /connection refused/,
  );
  await assert.rejects(
    withTimeout(() => { throw new Error("bad config"); }, 1000, "db"),
    /bad config/,
  );
});

test("retry succeeds after transient failures", async () => {
  let calls = 0;
  const value = await retry(async () => {
    calls++;
    if (calls < 3) throw new Error("flaky");
    return "ok";
  });
  assert.equal(value, "ok");
  assert.equal(calls, 3);
});

test("retry rejects invalid attempt counts", async () => {
  for (const attempts of [0, -1, 1.5, NaN]) {
    await assert.rejects(retry(async () => "ok", { attempts }), RangeError);
  }
});

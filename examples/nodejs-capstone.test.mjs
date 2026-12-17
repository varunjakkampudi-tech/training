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

test("withTimeout rejects slow work", async () => {
  await assert.rejects(withTimeout(new Promise((r) => setTimeout(r, 50)), 5, "db"), /db timed out/);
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

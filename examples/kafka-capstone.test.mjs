import assert from "node:assert/strict";
import test from "node:test";
import { createIdempotentConsumer, partitionForKey } from "./kafka-capstone/consumer.mjs";

const rec = (offset, eventId, partition = 0) => ({
  topic: "orders", partition, offset, key: `o${offset}`, eventId, value: {},
});

function gate() {
  let release;
  const promise = new Promise((resolve) => { release = resolve; });
  return { promise, release };
}

test("duplicate delivery processed once", async () => {
  let effects = 0;
  const c = createIdempotentConsumer({ handler: async () => { effects++; } });
  assert.equal((await c.consume(rec(5, "e1"))).status, "processed");
  assert.equal((await c.consume(rec(5, "e1"))).status, "duplicate-skipped");
  assert.equal(effects, 1);
  assert.equal(c.committedOffset(), 5);
});

test("concurrent duplicates join one in-flight run", async () => {
  let effects = 0;
  const blocked = gate();
  const c = createIdempotentConsumer({
    handler: async () => { effects++; await blocked.promise; },
  });
  // All three copies arrive while the first is still running.
  const first = c.consume(rec(5, "e1"));
  const second = c.consume(rec(5, "e1"));
  const third = c.consume(rec(6, "e1")); // same event republished at a later offset
  blocked.release();
  assert.equal((await first).status, "processed");
  assert.equal((await second).status, "duplicate-skipped");
  assert.equal((await third).status, "duplicate-skipped");
  assert.equal(effects, 1);
  assert.equal(c.committedOffset(0), 6); // the duplicate's own offset completes too
});

test("offset does not advance past an unfinished earlier offset", async () => {
  const blocked = gate();
  const c = createIdempotentConsumer({
    handler: async (record) => { if (record.offset === 5) await blocked.promise; },
  });
  const slow = c.consume(rec(5, "e5"));
  const fast = c.consume(rec(6, "e6"));
  assert.equal((await fast).status, "processed");
  // 6 is done but 5 is not: committing 6 would skip 5 after a restart.
  assert.equal(c.committedOffset(0), 4);
  blocked.release();
  assert.equal((await slow).status, "processed");
  assert.equal(c.committedOffset(0), 6); // contiguous run 5,6 now commits
});

test("watermarks are per partition, not one global maximum", async () => {
  const blocked = gate();
  const c = createIdempotentConsumer({
    handler: async (record) => { if (record.partition === 0) await blocked.promise; },
  });
  const slow = c.consume(rec(0, "p0e0", 0));
  assert.equal((await c.consume(rec(0, "p1e0", 1))).status, "processed");
  assert.equal(c.committedOffset(1), 0);
  assert.equal(c.committedOffset(0), -1); // partition 1 progress must not cover partition 0
  assert.throws(() => c.committedOffset(), /needs a partition/);
  blocked.release();
  await slow;
  assert.equal(c.committedOffset(0), 0);
});

test("stated initial offset keeps a gap open even if later offsets arrive first", async () => {
  const c = createIdempotentConsumer({
    handler: async () => {},
    initialOffsets: { "orders:0": 5 },
  });
  await c.consume(rec(6, "e6"));
  assert.equal(c.committedOffset(0), 4); // 5 has not been seen, let alone completed
  await c.consume(rec(5, "e5"));
  assert.equal(c.committedOffset(0), 6);
});

test("poison record dead-letters without blocking partition", async () => {
  const c = createIdempotentConsumer({ handler: async () => { throw new Error("bad"); }, maxRetries: 2 });
  const r = await c.consume(rec(6, "e2"));
  assert.equal(r.status, "dead-lettered");
  assert.equal(c.deadLetters.length, 1);
  assert.equal(c.committedOffset(), 6);
});

test("dead-letter above a gap still waits for the gap", async () => {
  const blocked = gate();
  const c = createIdempotentConsumer({
    maxRetries: 0,
    handler: async (record) => {
      if (record.offset === 5) await blocked.promise;
      if (record.offset === 6) throw new Error("poison");
    },
  });
  const slow = c.consume(rec(5, "e5"));
  assert.equal((await c.consume(rec(6, "e6"))).status, "dead-lettered");
  assert.equal(c.committedOffset(0), 4);
  blocked.release();
  await slow;
  assert.equal(c.committedOffset(0), 6);
});

test("concurrent duplicates of a poison record dead-letter once, redelivery retries", async () => {
  let calls = 0;
  const c = createIdempotentConsumer({
    maxRetries: 1,
    handler: async () => { calls++; throw new Error("bad"); },
  });
  const [first, second] = await Promise.all([c.consume(rec(5, "e1")), c.consume(rec(5, "e1"))]);
  assert.equal(first.status, "dead-lettered");
  assert.deepEqual(second, { status: "duplicate-skipped", outcome: "dead-lettered" });
  assert.equal(calls, 2); // one run: initial attempt + one retry, not two runs
  assert.equal(c.deadLetters.length, 1);
  // Not marked processed: a later redelivery is a fresh attempt.
  assert.equal((await c.consume(rec(5, "e1"))).status, "dead-lettered");
  assert.equal(calls, 4);
  assert.equal(c.deadLetters.length, 2);
});

test("records without dedup identity or a valid offset are rejected", () => {
  const c = createIdempotentConsumer({ handler: async () => {} });
  assert.throws(() => c.consume(rec(5, "")), /eventId is required/);
  assert.throws(() => c.consume({ ...rec(5, "e1"), offset: -1 }), /offset/);
  assert.throws(() => c.consume({ ...rec(5, "e1"), partition: 1.5 }), /partition/);
});

test("same key always same partition", () => {
  assert.equal(partitionForKey("order-42", 12), partitionForKey("order-42", 12));
});

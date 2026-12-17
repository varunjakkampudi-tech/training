import assert from "node:assert/strict";
import test from "node:test";
import { createIdempotentConsumer, partitionForKey } from "./kafka-capstone/consumer.mjs";

test("duplicate delivery processed once", async () => {
  let effects = 0;
  const c = createIdempotentConsumer({ handler: async () => { effects++; } });
  const rec = { topic: "orders", partition: 0, offset: 5, key: "o1", eventId: "e1", value: {} };
  assert.equal((await c.consume(rec)).status, "processed");
  assert.equal((await c.consume(rec)).status, "duplicate-skipped");
  assert.equal(effects, 1);
  assert.equal(c.committedOffset(), 5);
});

test("poison record dead-letters without blocking partition", async () => {
  const c = createIdempotentConsumer({ handler: async () => { throw new Error("bad"); }, maxRetries: 2 });
  const r = await c.consume({ topic: "orders", partition: 0, offset: 6, key: "o2", eventId: "e2", value: {} });
  assert.equal(r.status, "dead-lettered");
  assert.equal(c.deadLetters.length, 1);
  assert.equal(c.committedOffset(), 6);
});

test("same key always same partition", () => {
  assert.equal(partitionForKey("order-42", 12), partitionForKey("order-42", 12));
});

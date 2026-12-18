// Kafka capstone core: idempotent consumer with dedup + DLQ + offset discipline.
// At-least-once delivery + an idempotent handler gives effectively-once
// effects only when the dedup record is durable and atomic with the effect.
//
// Durability limits of THIS example (read before copying it):
// - The dedup set, in-flight map, dead letters, and per-partition watermarks
//   are all in memory. A restart forgets every processed eventId, so a
//   redelivered record runs the handler again.
// - Recording "processed" is not atomic with the handler's side effect. A
//   crash after the effect but before the offset commit means redelivery,
//   so the handler itself must still be idempotent (upsert / unique key).
// - In production, persist the eventId in a database unique key inside the
//   same transaction as the business write, persist dead letters, and commit
//   offsets to Kafka only after that transaction succeeds. Bound dedup
//   retention to at least the redelivery/replay window; this Set grows
//   without limit.
// - Offsets are plain numbers here; real Kafka offsets can exceed
//   Number.MAX_SAFE_INTEGER in long-lived partitions, where a 64-bit type
//   from the client library is required.

export function createIdempotentConsumer({ handler, maxRetries = 3, initialOffsets = {} }) {
  if (typeof handler !== "function") throw new TypeError("handler must be a function");
  if (!Number.isSafeInteger(maxRetries) || maxRetries < 0) {
    throw new RangeError("maxRetries must be a non-negative integer");
  }
  const processed = new Set(); // dedup store stand-in (durable unique key in prod)
  const inFlight = new Map(); // eventId -> Promise<outcome>, registered before handler runs
  const deadLetters = [];
  // Per topic-partition: watermark = highest offset such that it and every
  // offset back to the start of the assignment are complete. `completed`
  // holds finished offsets above the watermark that are waiting on a gap.
  const partitions = new Map();

  function partitionState(record) {
    const key = `${record.topic ?? ""}\0${record.partition}`;
    let state = partitions.get(key);
    if (!state) {
      // The first record seen for a partition defines where this assignment
      // starts, unless the caller states the true start via initialOffsets
      // (keyed "topic:partition" or just the partition number). Without a
      // stated start, an unseen earlier offset cannot be detected.
      const stated = initialOffsets[`${record.topic}:${record.partition}`] ?? initialOffsets[record.partition];
      const start = stated === undefined ? record.offset : stated;
      if (!Number.isSafeInteger(start) || start < 0) {
        throw new RangeError("initial offset must be a non-negative integer");
      }
      state = { topic: record.topic, partition: record.partition, watermark: start - 1, completed: new Set() };
      partitions.set(key, state);
    }
    return state;
  }

  // Mark one offset complete and advance the watermark only over the
  // contiguous run of completed offsets. An out-of-order completion above
  // a gap is remembered, never committed past the gap: committing past an
  // unfinished offset would skip it forever after a restart.
  function completeOffset(state, offset) {
    if (offset <= state.watermark) return;
    state.completed.add(offset);
    while (state.completed.delete(state.watermark + 1)) state.watermark++;
  }

  async function runWithRetries(record) {
    let attempt = 0;
    while (true) {
      try {
        await handler(record);
        processed.add(record.eventId);
        return { status: "processed", attempts: attempt + 1 };
      } catch (err) {
        attempt++;
        if (attempt > maxRetries) {
          // Dead-lettering completes the offset so one poison record does
          // not block the partition, but the eventId is NOT marked
          // processed: a later redelivery is retried, not skipped.
          deadLetters.push({ record, error: String(err?.message ?? err) });
          return { status: "dead-lettered", attempts: attempt };
        }
      }
    }
  }

  // Not an async function: validation, partition registration, and the
  // in-flight entry all happen synchronously, before the handler is
  // invoked, so a duplicate delivered while the first copy is still
  // running joins that work instead of starting a second handler run.
  function consume(record) {
    if (record === null || typeof record !== "object") throw new TypeError("record must be an object");
    if (record.eventId === undefined || record.eventId === null || record.eventId === "") {
      throw new TypeError("record.eventId is required for dedup");
    }
    if (!Number.isSafeInteger(record.partition) || record.partition < 0) {
      throw new TypeError("record.partition must be a non-negative integer");
    }
    if (!Number.isSafeInteger(record.offset) || record.offset < 0) {
      throw new TypeError("record.offset must be a non-negative integer");
    }
    const state = partitionState(record);

    if (processed.has(record.eventId)) {
      completeOffset(state, record.offset);
      return Promise.resolve({ status: "duplicate-skipped" });
    }
    const joined = inFlight.get(record.eventId);
    if (joined) {
      // Concurrent duplicate: wait for the single in-flight run, then
      // complete this copy's own offset (it may sit on another partition).
      return joined.then((outcome) => {
        completeOffset(state, record.offset);
        return { status: "duplicate-skipped", outcome: outcome.status };
      });
    }

    let settle;
    const outcomePromise = new Promise((resolve) => { settle = resolve; });
    inFlight.set(record.eventId, outcomePromise);
    return (async () => {
      try {
        const outcome = await runWithRetries(record);
        completeOffset(state, record.offset);
        settle(outcome);
        return outcome;
      } finally {
        // `processed` was updated before this point on success, so a
        // duplicate arriving after cleanup is still skipped; after a
        // dead-letter it is free to retry.
        if (inFlight.get(record.eventId) === outcomePromise) inFlight.delete(record.eventId);
      }
    })();
  }

  // committedOffset(partition, topic?) -> that partition's watermark, or -1
  // if nothing is known about it. With no arguments it returns the only
  // known partition's watermark; with several partitions a single number
  // would be a lie, so it throws and asks for the partition.
  function committedOffset(partition, topic) {
    if (partition === undefined) {
      if (partitions.size === 0) return -1;
      if (partitions.size > 1) {
        throw new TypeError("committedOffset needs a partition when several are known");
      }
      return [...partitions.values()][0].watermark;
    }
    for (const state of partitions.values()) {
      if (state.partition === partition && (topic === undefined || state.topic === topic)) {
        return state.watermark;
      }
    }
    return -1;
  }

  return { consume, deadLetters, committedOffset };
}

export function partitionForKey(key, partitions) {
  // Stable hash routing: same key -> same partition -> ordering per key.
  let hash = 0;
  for (const ch of key) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
  return hash % partitions;
}

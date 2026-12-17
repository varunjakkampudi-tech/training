// Kafka capstone core: idempotent consumer with dedup + DLQ + offset discipline.
// At-least-once delivery + idempotent handler = effectively-once effects.
export function createIdempotentConsumer({ handler, maxRetries = 3 }) {
  const processed = new Set(); // dedup store stand-in (DB unique key in prod)
  const deadLetters = [];
  let committedOffset = -1;

  async function consume(record) {
    // record: { topic, partition, offset, key, eventId, value }
    if (processed.has(record.eventId)) {
      committedOffset = Math.max(committedOffset, record.offset);
      return { status: "duplicate-skipped" };
    }
    let attempt = 0;
    while (true) {
      try {
        await handler(record);
        processed.add(record.eventId);
        committedOffset = Math.max(committedOffset, record.offset);
        return { status: "processed", attempts: attempt + 1 };
      } catch (err) {
        attempt++;
        if (attempt > maxRetries) {
          deadLetters.push({ record, error: String(err?.message ?? err) });
          committedOffset = Math.max(committedOffset, record.offset); // do not block partition
          return { status: "dead-lettered", attempts: attempt };
        }
      }
    }
  }
  return { consume, deadLetters, committedOffset: () => committedOffset };
}

export function partitionForKey(key, partitions) {
  // Stable hash routing: same key -> same partition -> ordering per key.
  let hash = 0;
  for (const ch of key) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
  return hash % partitions;
}

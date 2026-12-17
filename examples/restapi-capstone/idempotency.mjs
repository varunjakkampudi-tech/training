// REST capstone: idempotency-key store + ETag conditional writes.

export function createIdempotencyStore() {
  const records = new Map();
  return {
    execute(key, requestHash, fn) {
      const existing = records.get(key);
      if (existing) {
        if (existing.requestHash !== requestHash) {
          return { status: 409, body: { error: "idempotency key reused with different body" }, replayed: false };
        }
        return { ...existing.response, replayed: true };
      }
      const response = fn();
      records.set(key, { requestHash, response });
      return { ...response, replayed: false };
    },
  };
}

export function conditionalUpdate(resource, ifMatch, changes) {
  if (!ifMatch) return { status: 428, body: { error: "If-Match required" } };
  if (ifMatch !== resource.etag) return { status: 412, body: { error: "precondition failed" } };
  const updated = { ...resource, ...changes, version: resource.version + 1 };
  updated.etag = `"v${updated.version}"`;
  return { status: 200, body: updated };
}

export function problem(status, title, detail) {
  return { type: "about:blank", title, status, detail };
}

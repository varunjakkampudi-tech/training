/** Read LF-terminated JSON object records, with a bounded unparsed line. */
export async function* readDispatchRecords(body, { maxLineUnits = 4096 } = {}) {
  if (!Number.isSafeInteger(maxLineUnits) || maxLineUnits < 1) {
    throw new RangeError('maxLineUnits must be a positive safe integer');
  }
  const reader = body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let pending = '';
  let ended = false;
  try {
    while (true) {
      const { value, done } = await reader.read();
      const text = done ? decoder.decode() : decoder.decode(value, { stream: true });
      let start = 0;
      while (start < text.length) {
        const boundary = text.indexOf('\n', start);
        const end = boundary === -1 ? text.length : boundary;
        if (pending.length + end - start > maxLineUnits) {
          throw new RangeError('Dispatch record too long');
        }
        pending += text.slice(start, end);
        if (boundary === -1) break;
        const record = JSON.parse(pending);
        if (!record || Array.isArray(record) || typeof record !== 'object') {
          throw new TypeError('Dispatch record must be an object');
        }
        pending = '';
        start = boundary + 1;
        yield record;
      }
      if (done) {
        if (pending.length !== 0) throw new SyntaxError('Missing dispatch record terminator');
        ended = true;
        return;
      }
    }
  } finally {
    try {
      if (!ended) await reader.cancel();
    } catch {
      // A failed or already-closed stream must not hide the original error.
    } finally {
      reader.releaseLock();
    }
  }
}

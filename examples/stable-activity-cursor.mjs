import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';

const filters = new Set(['all', 'open', 'closed']);
const compare = (a, b) => b.timestamp - a.timestamp || b.id - a.id;
const sign = (secret, text) => createHmac('sha256', secret).update(text).digest();

function encode(secret, position) {
  const data = Buffer.from(JSON.stringify(position)).toString('base64url');
  return data + '.' + sign(secret, data).toString('base64url');
}

function decode(secret, cursor) {
  if (cursor.length > 256 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(cursor)) return null;
  const [data, tag] = cursor.split('.');
  const signature = Buffer.from(tag, 'base64url');
  if (signature.toString('base64url') !== tag || !timingSafeEqual(signature, sign(secret, data))) return null;
  try {
    const [version, generation, filter, timestamp, id] = JSON.parse(Buffer.from(data, 'base64url'));
    return version === 1 && Number.isSafeInteger(generation) && filters.has(filter)
      && Number.isSafeInteger(timestamp) && Number.isSafeInteger(id)
      ? { generation, filter, timestamp, id } : null;
  } catch {
    return null;
  }
}

function firstStrictlyAfter(rows, boundary) {
  let low = 0;
  let high = rows.length;
  while (low < high) {
    const middle = low + Math.floor((high - low) / 2);
    if (compare(rows[middle], boundary) <= 0) low = middle + 1;
    else high = middle;
  }
  return low;
}

function memoryStore(retain) {
  if (!Number.isSafeInteger(retain) || retain < 1) throw new RangeError('retain must be a positive integer');
  const secret = randomBytes(32);
  const snapshots = new Map();
  let latest = 0;
  function publish(ordered) {
    snapshots.set(++latest, new Map([
      ['all', ordered],
      ['open', ordered.filter(row => row.status === 'open')],
      ['closed', ordered.filter(row => row.status === 'closed')],
    ]));
    if (snapshots.size > retain) snapshots.delete(snapshots.keys().next().value);
  }
  publish([]);
  return { secret, publish, read(generation, filter, boundary, limit) {
    generation ??= latest;
    const snapshot = snapshots.get(generation);
    if (!snapshot) return null;
    const rows = snapshot.get(filter);
    const start = boundary ? firstStrictlyAfter(rows, boundary) : 0;
    return { generation, rows: rows.slice(start, start + limit) };
  } };
}

// A fixture-side publisher, not an administrative HTTP endpoint.
export function createFeedFixture({ retain = 2, store = memoryStore(retain) } = {}) {
  const { secret } = store;
  function publish(rows) {
    const ids = new Set();
    const ordered = rows.map(({ id, timestamp, status }) => {
      if (!Number.isSafeInteger(id) || !Number.isSafeInteger(timestamp) || ids.has(id)
          || (status !== 'open' && status !== 'closed')) throw new TypeError('Invalid activity row');
      ids.add(id);
      return { id, timestamp, status };
    }).sort(compare);
    return store.publish(ordered);
  }
  const server = createServer((req, res) => {
    function reply(status, body) {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(body));
    }
    let url;
    try {
      url = new URL(req.url, 'http://127.0.0.1');
    } catch {
      return reply(400, { error: 'invalid_request' });
    }
    if (url.pathname !== '/activity') return reply(404, { error: 'not_found' });
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return reply(405, { error: 'method_not_allowed' });
    }
    if (['filter', 'limit', 'cursor'].some(param => url.searchParams.getAll(param).length > 1)) {
      return reply(400, { error: 'invalid_request' });
    }
    const filter = url.searchParams.get('filter') ?? 'all';
    const rawLimit = url.searchParams.get('limit') ?? '2';
    if (!filters.has(filter) || !/^[1-5]$/.test(rawLimit)) return reply(400, { error: 'invalid_request' });

    const cursor = url.searchParams.get('cursor');
    const boundary = cursor === null ? null : decode(secret, cursor);
    if (cursor !== null && !boundary) return reply(400, { error: 'invalid_cursor' });
    if (boundary && boundary.filter !== filter) return reply(400, { error: 'cursor_filter_mismatch' });
    let page;
    try {
      page = store.read(boundary?.generation, filter, boundary, Number(rawLimit) + 1);
    } catch {
      return reply(503, { error: 'snapshot_unavailable' });
    }
    if (!page) return reply(410, { error: 'snapshot_expired', restart: true });
    const { generation, rows: window } = page;
    const items = window.slice(0, Number(rawLimit));
    const last = items.at(-1);
    const nextCursor = window.length === items.length ? null
      : encode(secret, [1, generation, filter, last.timestamp, last.id]);
    return reply(200, { items, nextCursor });
  });
  return { server, publish };
}

/** Offline loopback experiment: durable conditional writes and response receipts. */
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { TextDecoder } from 'node:util';

const [file, mode] = process.argv.slice(2);
if (!file || (mode !== undefined && mode !== 'exit-after-commit')) {
  throw new Error('usage: node http-durable-conditional-replay.mjs <disposable-db> [exit-after-commit]');
}
const MAX_BODY = 256;
const MAX_RECEIPTS = 64;
const ACTORS = new Set(['demo-a', 'demo-b']);
const db = new DatabaseSync(file);
db.exec(`
  PRAGMA busy_timeout=2000;
  CREATE TABLE IF NOT EXISTS document (
    actor TEXT PRIMARY KEY, version INTEGER NOT NULL, title TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS receipt (
    actor TEXT NOT NULL, operation_key TEXT NOT NULL, digest TEXT NOT NULL,
    status INTEGER NOT NULL, body TEXT NOT NULL,
    PRIMARY KEY(actor, operation_key)
  );
  INSERT OR IGNORE INTO document VALUES ('demo-a',1,'First draft'),('demo-b',1,'First draft');
`);

const readDoc = db.prepare('SELECT version,title FROM document WHERE actor=?');
const getReceipt = db.prepare('SELECT digest,status,body FROM receipt WHERE actor=? AND operation_key=?');
const replaceDoc = db.prepare('UPDATE document SET title=?,version=version+1 WHERE actor=? AND version=?');
const saveReceipt = db.prepare('INSERT INTO receipt VALUES (?,?,?,?,?)');
const countReceipts = db.prepare('SELECT count(*) AS count FROM receipt');
const tag = version => '"v' + version + '"';
const problem = (status, code) => ({ status, body: JSON.stringify({ code }) });
function representation(row) {
  return { status: 200, etag: tag(row.version), body: JSON.stringify({ title: row.title }) };
}
function singleHeader(request, name) {
  const values = request.headersDistinct[name];
  return values?.length === 1 ? values[0] : undefined;
}

function update(actor, operationKey, match, title) {
  const digest = createHash('sha256').update(JSON.stringify(['PUT', '/document', match, title])).digest('hex');
  db.exec('BEGIN IMMEDIATE');
  try {
    const previous = getReceipt.get(actor, operationKey);
    let result;
    if (previous) {
      result = previous.digest === digest ? previous : problem(409, 'key-conflict');
    } else {
      const current = readDoc.get(actor);
      if (tag(current.version) !== match) {
        result = problem(412, 'stale-version');
      } else if (countReceipts.get().count >= MAX_RECEIPTS) {
        result = problem(503, 'receipt-capacity-full');
      } else {
        const changed = replaceDoc.run(title, actor, current.version).changes;
        if (changed !== 1) throw new Error('conditional version update changed an unexpected row count');
        const saved = readDoc.get(actor);
        // The receipt is historical. Do not attach a current-resource ETag to it.
        result = { status: 200, body: JSON.stringify({ title: saved.title, revision: saved.version }) };
        saveReceipt.run(actor, operationKey, digest, result.status, result.body);
        result.createdReceipt = true;
      }
    }
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function send(response, result) {
  response.writeHead(result.status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(result.body),
    ...(result.etag ? { ETag: result.etag } : {}),
    ...(result.status === 405 ? { Allow: 'GET, PUT' } : {}),
  });
  response.end(result.body);
}

async function putInput(request) {
  const key = singleHeader(request, 'idempotency-key');
  const match = singleHeader(request, 'if-match');
  if (!request.headersDistinct['if-match']) return problem(428, 'if-match-required');
  if (!/^"v[1-9][0-9]{0,8}"$/.test(match ?? '')) return problem(400, 'single-strong-tag-required');
  if (!/^[a-zA-Z0-9_-]{1,48}$/.test(key ?? '')) return problem(400, 'valid-key-required');
  if (singleHeader(request, 'content-type') !== 'application/json') return problem(415, 'json-required');
  const length = singleHeader(request, 'content-length');
  if (!/^[0-9]{1,3}$/.test(length ?? '') || request.headersDistinct['transfer-encoding']) {
    return problem(400, 'bounded-length-required');
  }
  if (Number(length) > MAX_BODY) return problem(413, 'body-too-large');
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY) return problem(413, 'body-too-large');
    chunks.push(chunk);
  }
  let data;
  try {
    data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    return problem(400, 'invalid-json');
  }
  if (!data || typeof data !== 'object' || Object.keys(data).length !== 1 ||
      typeof data.title !== 'string' || !/^[a-zA-Z0-9 ._-]{1,64}$/.test(data.title) ||
      !data.title.trim()) return problem(400, 'invalid-title');
  return { key, match, title: data.title.trim() };
}

const server = createServer({ maxHeaderSize: 4096, requestTimeout: 3000, headersTimeout: 2000 }, async (request, response) => {
  try {
    if (request.url !== '/document') return send(response, problem(404, 'not-found'));
    const actor = singleHeader(request, 'x-lab-actor');
    if (!ACTORS.has(actor)) return send(response, problem(403, 'fixture-actor-required'));
    if (request.method === 'GET') return send(response, representation(readDoc.get(actor)));
    if (request.method !== 'PUT') return send(response, problem(405, 'method-unsupported'));
    const input = await putInput(request);
    if ('status' in input) {
      request.resume();
      return send(response, input);
    }
    const result = update(actor, input.key, input.match, input.title);
    if (result.createdReceipt && mode === 'exit-after-commit') process.exit(71);
    send(response, result);
  } catch {
    if (!response.destroyed) send(response, problem(500, 'fixture-operation-failed'));
  }
});
server.timeout = 3000;
server.listen(0, '127.0.0.1', () => {
  const port = server.address().port;
  if (process.send) process.send({ port });
  else console.log('http://127.0.0.1:' + port);
});

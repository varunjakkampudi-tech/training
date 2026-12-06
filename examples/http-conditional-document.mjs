import { createServer } from 'node:http';
import { once } from 'node:events';

const cacheControl = 'private, no-cache';
const tags = /^(W\/)?"v[1-9][0-9]*"$/;
const tag = (revision) => '"v' + revision + '"';

async function readTitle(request) {
  if (request.headers['content-type'] !== 'application/json') return { status: 415 };
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size <= 1024) chunks.push(chunk);
  }
  if (size > 1024) return { status: 413 };
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (
      !value || Array.isArray(value) ||
      Object.keys(value).length !== 1 || typeof value.title !== 'string' ||
      value.title.trim().length < 1 || value.title.length > 80
    ) return { status: 422 };
    return { title: value.title.trim() };
  } catch {
    return { status: 400 };
  }
}

export async function startConditionalDocument() {
  let document = { title: 'Initial draft', revision: 1 };
  const server = createServer((request, response) => {
    async function handle() {
      const reply = (status, body, etag) => {
        response.writeHead(status, {
          'Cache-Control': cacheControl,
          ...(etag ? { ETag: etag } : {}),
          ...(body ? { 'Content-Type': 'application/json; charset=utf-8' } : {}),
        });
        response.end(body ? JSON.stringify(body) : undefined);
      };
      if (request.url !== '/document') return reply(404, { error: 'not_found' });
      if (request.method === 'GET') {
        const candidate = request.headers['if-none-match'];
        if (candidate !== undefined && !tags.test(candidate)) {
          return reply(400, { error: 'one_fixture_tag_only' });
        }
        const current = tag(document.revision);
        if (candidate?.replace(/^W\//, '') === current) return reply(304, undefined, current);
        return reply(200, document, current);
      }
      if (request.method !== 'PUT') {
        response.setHeader('Allow', 'GET, PUT');
        return reply(405, { error: 'method_not_allowed' });
      }

      const condition = request.headers['if-match'];
      if (condition === undefined) return reply(428, { error: 'precondition_required' });
      if (!tags.test(condition)) return reply(400, { error: 'one_fixture_tag_only' });
      const input = await readTitle(request);
      if ('status' in input) return reply(input.status, { error: 'invalid_document' });
      // Compare and update together after awaiting the body. There is no async gap here.
      if (condition !== tag(document.revision)) {
        return reply(412, { error: 'stale_document' }, tag(document.revision));
      }
      document = { title: input.title, revision: document.revision + 1 };
      return reply(200, document, tag(document.revision));
    }
    handle().catch(() => {
      if (!response.headersSent) response.writeHead(500, { Connection: 'close' });
      response.end();
    });
  });
  server.requestTimeout = 4000;
  server.headersTimeout = 3000;
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    url: 'http://127.0.0.1:' + server.address().port + '/document',
    close: () => new Promise((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve())),
  };
}

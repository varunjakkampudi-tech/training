import {createServer} from 'node:http';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createElement as h, Suspense, use} from 'react';
import {renderToPipeableStream} from 'react-dom/server';

function deferred() {
  let resolvePromise;
  const promise = new Promise(resolveValue => { resolvePromise = resolveValue; });
  return {promise, resolve: resolvePromise};
}

function Reviews({promise}) {
  const text = use(promise);
  return h('p', {id: 'review-result'}, text);
}

function Page({promise}) {
  return h('html', {lang: 'en'},
    h('head', null,
      h('meta', {charSet: 'utf-8'}),
      h('meta', {name: 'viewport', content: 'width=device-width, initial-scale=1'}),
      h('title', null, 'React streaming SSR lab')),
    h('body', null,
      h('main', {style: {fontFamily: 'system-ui', lineHeight: 1.5, maxWidth: '42rem', margin: '2rem auto', padding: '0 1rem'}},
        h('h1', null, 'The server-rendered shell is ready'),
        h('p', null, 'This critical content does not wait for the review boundary.'),
        h(Suspense, {fallback: h('p', {id: 'review-pending', role: 'status'}, 'Waiting for the server review…')},
          h(Reviews, {promise})))));
}

export function createStreamingSsrServer({autoResolveMs = 1200} = {}) {
  const pending = new Map();
  return createServer((request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1');
    if (url.pathname === '/__release' && request.method === 'POST') {
      const entry = pending.get(url.searchParams.get('id'));
      if (!entry) return response.writeHead(404).end('No pending review for that id');
      pending.delete(url.searchParams.get('id'));
      clearTimeout(entry.timer);
      entry.resolve('The review arrived in a later server-rendered chunk.');
      return response.writeHead(202).end('Released');
    }
    if (url.pathname !== '/' || request.method !== 'GET') return response.writeHead(404).end('Not found');

    const id = url.searchParams.get('id');
    if (!id || !/^[a-zA-Z0-9_-]{1,80}$/u.test(id) || pending.has(id)) {
      return response.writeHead(400).end('Use a unique alphanumeric id query parameter');
    }
    const gate = deferred();
    const hold = url.searchParams.get('hold') === '1';
    const timer = hold ? undefined : setTimeout(() => {
      pending.delete(id);
      gate.resolve('The review arrived in a later server-rendered chunk.');
    }, autoResolveMs);
    pending.set(id, {resolve: gate.resolve, timer});

    let stream;
    const clearPending = () => {
      const entry = pending.get(id);
      if (entry) clearTimeout(entry.timer);
      pending.delete(id);
    };
    response.once('close', () => {
      if (!response.writableEnded) {
        clearPending();
        stream?.abort();
      }
    });
    stream = renderToPipeableStream(h(Page, {promise: gate.promise}), {
      onShellReady() {
        response.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'});
        stream.pipe(response);
      },
      onShellError(error) {
        clearPending();
        if (!response.headersSent) response.writeHead(500, {'content-type': 'text/plain; charset=utf-8'});
        response.end('The initial HTML shell could not be rendered.');
        console.error('React streaming shell failed:', error);
      },
      onError(error) {
        console.error('React streaming render error:', error);
      },
    });
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = createStreamingSsrServer();
  server.listen(0, '127.0.0.1', () => {
    const {port} = server.address();
    console.log(`React streaming SSR lab: http://127.0.0.1:${port}/?id=practice`);
  });
  const shutdown = () => server.close(() => process.exit(0));
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

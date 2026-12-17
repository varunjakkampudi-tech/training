import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const html = await readFile(new URL('./index.html', import.meta.url));
const bundle = await build({
  entryPoints: [fileURLToPath(new URL('./streaming.jsx', import.meta.url))],
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'browser',
  target: ['es2022'],
  jsx: 'automatic',
});
const javascript = bundle.outputFiles[0].contents;

const server = createServer((request, response) => {
  if (request.url === '/app.js') {
    response.writeHead(200, {'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store'});
    response.end(javascript);
    return;
  }
  if (request.url === '/' || request.url?.startsWith('/?')) {
    response.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'});
    response.end(html);
    return;
  }
  response.writeHead(404, {'content-type': 'text/plain; charset=utf-8'});
  response.end('Not found');
});

server.listen(0, '127.0.0.1', () => {
  const address = server.address();
  console.log(`React Router v7 promise lab: http://127.0.0.1:${address.port}/`);
});

function shutdown() { server.close(() => process.exit(0)); }
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);

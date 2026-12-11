import { createServer } from 'node:http';
import { once } from 'node:events';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from './react-optimistic/node_modules/esbuild/lib/main.js';

export async function startErrorScopeLab() {
  const result = await build({
    entryPoints: [fileURLToPath(new URL('./react-error-scope-app.jsx', import.meta.url))],
    nodePaths: [fileURLToPath(new URL('./react-optimistic/node_modules/', import.meta.url))],
    bundle: true,
    write: false,
    define: { 'process.env.NODE_ENV': '"production"' },
  });
  const routes = new Map([
    ['/', ['text/html; charset=utf-8', '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>React incident drill</title><div id="app"></div><script defer src="/app.js"></script></html>']],
    ['/app.js', ['text/javascript; charset=utf-8', result.outputFiles[0].contents]],
  ]);
  const server = createServer((request, response) => {
    const route = request.method === 'GET' && routes.get(request.url);
    if (!route) return response.writeHead(404).end();
    response.writeHead(200, { 'Content-Type': route[0], 'Cache-Control': 'no-store' }).end(route[1]);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    origin: 'http://127.0.0.1:' + server.address().port,
    close: () => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())),
  };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const lab = await startErrorScopeLab();
  console.log('Open ' + lab.origin + '; Ctrl+C to stop.');
}

import { build } from 'esbuild';
import { createServer } from 'node:http';
import { fileURLToPath, pathToFileURL } from 'node:url';

const html = '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width, initial-scale=1">' +
  '<title>Workspace settings lab</title></head><body><div id="root"></div>' +
  '<script src="/app.js" defer></script></body></html>';

export async function startLab() {
  const result = await build({
    entryPoints: [fileURLToPath(new URL('./app.jsx', import.meta.url))],
    bundle: true, write: false, format: 'iife', platform: 'browser',
    define: { 'process.env.NODE_ENV': '"production"' },
  });
  const server = createServer((request, response) => {
    const asset = request.url === '/' ? ['text/html', html] : request.url === '/app.js' ?
      ['text/javascript', result.outputFiles[0].contents] : null;
    if (request.method !== 'GET' || !asset) return response.writeHead(404).end();
    response.writeHead(200, { 'Content-Type': asset[0] + '; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(asset[1]);
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return {
    url: 'http://127.0.0.1:' + server.address().port + '/',
    close: () => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const lab = await startLab();
  console.log(lab.url);
}

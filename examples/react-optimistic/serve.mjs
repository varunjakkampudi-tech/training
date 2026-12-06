import { build } from 'esbuild';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

const entry = fileURLToPath(new URL('./app.jsx', import.meta.url));
const bundle = await build({ entryPoints: [entry], bundle: true, write: false, minify: true,
  platform: 'browser', format: 'iife', define: { 'process.env.NODE_ENV': '"production"' } });
const html = `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Optimistic support board</title>
<style>body{font:1rem/1.6 system-ui;color:#162940;margin:1rem auto;max-width:44rem;padding:0 1rem}
button{font:inherit;min-height:2.75rem;padding:.4rem .7rem;margin:.2rem}[aria-disabled=true]{opacity:.65}
li{margin:1rem 0}li p{margin:.25rem 0}:focus-visible{outline:3px solid #14538c;outline-offset:3px}</style>
<div id="root"></div><script src="/app.js" defer></script></html>`;
const server = createServer((request, response) => {
  const content = request.url === '/' ? ['text/html; charset=utf-8', html]
    : request.url === '/app.js' ? ['text/javascript; charset=utf-8', bundle.outputFiles[0].contents] : null;
  if (request.method !== 'GET' || !content) return response.writeHead(404).end();
  response.writeHead(200, { 'Content-Type': content[0], 'Cache-Control': 'no-store' }).end(content[1]);
});
server.listen(0, '127.0.0.1', () => console.log('http://127.0.0.1:' + server.address().port + '/'));

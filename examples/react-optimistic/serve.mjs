import { build } from 'esbuild';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
import { readFile } from 'node:fs/promises';
import { transformAsync } from '@babel/core';
import compiler from 'babel-plugin-react-compiler';
import jsx from '@babel/plugin-transform-react-jsx';
import * as sass from 'sass';
import { createNoteEndpoint } from './versioned-note.mjs';
import { createReceiptEndpoint } from './receipt-note.mjs';

async function bundle(name, { development = false } = {}) {
  const entry = fileURLToPath(new URL(name, import.meta.url));
  const built = await build({ entryPoints: [entry], bundle: true, write: false, minify: true,
    platform: 'browser', format: 'iife', loader: { '.css': 'empty' },
    define: { 'process.env.NODE_ENV': JSON.stringify(development ? 'development' : 'production') } });
  return built.outputFiles[0].contents;
}

async function bundleCompilerFixture() {
  const entry = fileURLToPath(new URL('./compiler-fixture.jsx', import.meta.url));
  const source = await readFile(entry, 'utf8');
  const transformed = await transformAsync(source, {
    filename: entry,
    configFile: false,
    babelrc: false,
    plugins: [compiler, [jsx, {runtime: 'automatic'}]],
  });
  const built = await build({
    stdin: {contents: transformed.code, resolveDir: dirname(entry), sourcefile: 'compiler-fixture.js'},
    bundle: true,
    write: false,
    minify: true,
    platform: 'browser',
    format: 'iife',
    define: {'process.env.NODE_ENV': JSON.stringify('development')},
  });
  return built.outputFiles[0].contents;
}

function page(title, entry) {
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>body{font:1rem/1.6 system-ui;color:#162940;margin:1rem auto;max-width:44rem;padding:0 1rem}
button{font:inherit;min-height:2.75rem;padding:.4rem .7rem;margin:.2rem}[aria-disabled=true]{opacity:.65}
li{margin:1rem 0}li p{margin:.25rem 0}:focus-visible{outline:3px solid #14538c;outline-offset:3px}
textarea{display:block;box-sizing:border-box;width:100%;padding:.65rem;font:inherit}
blockquote{overflow-wrap:anywhere;white-space:pre-wrap}</style>
<div id="root"></div><script src="${entry}" defer></script></html>`;
}

const [board, drafts, conflict, crossTab, receipts, batch1] = await Promise.all([
  bundle('./app.jsx'), bundle('./draft-app.jsx'), bundle('./conflict-app.jsx'), bundle('./cross-tab-app.jsx'), bundle('./receipt-app.jsx'), bundle('./batch1-lab.jsx', { development: true }),
]);
const compilerFixture = await bundleCompilerFixture();
const [sassLab, sassCss] = await Promise.all([
  bundle('./sass-lab.jsx', {development: true}),
  Promise.resolve(sass.compile(fileURLToPath(new URL('./sass-lab.scss', import.meta.url)), {style: 'compressed'}).css),
]);
const note = createNoteEndpoint();
const receipt = createReceiptEndpoint();
const routes = new Map([
  ['/', ['text/html; charset=utf-8', page('Optimistic support board', '/app.js')]],
  ['/app.js', ['text/javascript; charset=utf-8', board]],
  ['/drafts', ['text/html; charset=utf-8', page('Recovering per-ticket drafts', '/drafts.js')]],
  ['/drafts.js', ['text/javascript; charset=utf-8', drafts]],
  ['/conflict', ['text/html; charset=utf-8', page('Saving a versioned note', '/conflict.js')]],
  ['/conflict.js', ['text/javascript; charset=utf-8', conflict]],
  ['/cross-tab', ['text/html; charset=utf-8', page('Keep cross-tab drafts separate', '/cross-tab.js')]],
  ['/cross-tab.js', ['text/javascript; charset=utf-8', crossTab]],
  ['/receipt', ['text/html; charset=utf-8', page('Recover a save after a lost reply', '/receipt.js')]],
  ['/receipt.js', ['text/javascript; charset=utf-8', receipts]],
  ['/batch1', ['text/html; charset=utf-8', page('React state, Suspense, form Actions and profiling workshop', '/batch1.js').replace('</title>', '</title><link rel="stylesheet" href="/batch1.css">')]],
  ['/batch1.js', ['text/javascript; charset=utf-8', batch1]],
  ['/batch1.css', ['text/css; charset=utf-8', await import('node:fs/promises').then(fs => fs.readFile(new URL('./batch1-lab.css', import.meta.url))) ]],
  ['/compiler', ['text/html; charset=utf-8', page('React Compiler fixture', '/compiler.js')]],
  ['/compiler.js', ['text/javascript; charset=utf-8', compilerFixture]],
  ['/sass', ['text/html; charset=utf-8', page('React Sass styling lab', '/sass.js').replace('</title>', '</title><link rel="stylesheet" href="/sass.css">')]],
  ['/sass.js', ['text/javascript; charset=utf-8', sassLab]],
  ['/sass.css', ['text/css; charset=utf-8', sassCss]],
]);

const server = createServer((request, response) => {
  const path = request.url?.split('?')[0]; // Query selects the synthetic revision; it is never echoed.
  if (path === '/api/versioned-note') return void note(request, response);
  if (path === '/api/receipted-note' || path === '/api/receipted-note/receipt') {
    void receipt(request, response).catch(() => response.destroy());
    return;
  }
  const content = routes.get(path);
  if (request.method !== 'GET' || !content) return response.writeHead(404).end();
  response.writeHead(200, { 'Content-Type': content[0], 'Cache-Control': 'no-store' }).end(content[1]);
});
server.listen(0, '127.0.0.1', () => {
  const origin = 'http://127.0.0.1:' + server.address().port;
  console.log(origin + '/');
  console.log('React batch 1 workshop: ' + origin + '/batch1');
  console.log('React compiler lab: ' + origin + '/compiler');
  console.log('React Sass lab: ' + origin + '/sass');
});

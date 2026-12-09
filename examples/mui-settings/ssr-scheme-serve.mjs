import React from 'react';
import {renderToString} from 'react-dom/server';
import {build} from 'esbuild';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {SchemeApp, scheme} from './ssr-scheme-app.mjs';

export async function startSchemeLab() {
  const bundle = await build({
    entryPoints:[fileURLToPath(new URL('./ssr-scheme-client.mjs',import.meta.url))],
    bundle:true, write:false, format:'iife', platform:'browser',
    define:{'process.env.NODE_ENV':'"development"'},
  });
  const app = bundle.outputFiles[0].contents;
  const server = createServer((req,res) => {
    const pathname = new URL(req.url ?? '/', 'http://127.0.0.1').pathname;
    if (req.method !== 'GET' || !['/','/mismatch','/hydrate.js'].includes(pathname)) return res.writeHead(404).end();
    if (pathname === '/hydrate.js') {
      return res.writeHead(200,{'Content-Type':'application/javascript','Cache-Control':'no-store'}).end(app);
    }
    const preference = (req.headers.cookie ?? '').split(';').map(entry => entry.trim())
      .filter(entry => entry.startsWith('training-scheme='));
    const initial = scheme(preference.length === 1 ? preference[0].slice(16) : undefined);
    const clientMode = pathname === '/mismatch' ? (initial === 'dark' ? 'light' : 'dark') : initial;
    const html = renderToString(React.createElement(SchemeApp,{initialMode:initial}));
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store'});
    res.end('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Theme settings</title>' +
      '<meta name="viewport" content="width=device-width,initial-scale=1"></head>' +
      '<body><div id="root" data-initial-scheme="' + clientMode + '">' + html +
      '</div><script defer src="/hydrate.js"></script></body></html>');
  });
  await new Promise((resolve,reject) => {
    server.once('error',reject);
    server.listen(0,'127.0.0.1',resolve);
  });
  return {url:'http://127.0.0.1:' + server.address().port + '/',
    close:() => new Promise((resolve,reject) => {
      server.close(error => error ? reject(error) : resolve());
      server.closeAllConnections();
    })};
}

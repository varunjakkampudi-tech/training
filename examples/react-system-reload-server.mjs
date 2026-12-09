import {createServer} from 'node:http';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import {build} from './react-optimistic/node_modules/esbuild/lib/main.js';
import {createReceiptEndpoint} from './react-optimistic/receipt-note.mjs';

export async function startReceiptLab() {
  const bundle = await build({
    entryPoints:[fileURLToPath(new URL('./react-system-reload-app.jsx',import.meta.url))],
    nodePaths:[fileURLToPath(new URL('./react-optimistic/node_modules/',import.meta.url))],
    bundle:true,write:false,define:{'process.env.NODE_ENV':'"production"'},
  });
  const endpoint = createReceiptEndpoint();
  const requests = [];
  const server = createServer(async (request,response) => {
    const path = request.url;
    const reply = (status,type,body) => response.writeHead(status,{
      'Content-Type':type,'Cache-Control':'no-store','Referrer-Policy':'no-referrer',
    }).end(body);
    if (request.method === 'GET' && path === '/') return reply(200,'text/html; charset=utf-8',
      '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>React receipt lab</title><div id="app"></div><script defer src="/app.js"></script></html>');
    if (request.method === 'GET' && path === '/app.js') return reply(200,'text/javascript; charset=utf-8',bundle.outputFiles[0].contents);
    if (!['/api/receipted-note','/api/receipted-note/receipt'].includes(path)) return reply(404,'text/plain','Not found');
    const id = request.headers['x-training-receipt-id'];
    requests.push({method:request.method,path,id:id ?? null});
    // Keep the operation ID out of the public URL; adapt the existing teaching handler internally.
    if (path.endsWith('/receipt') && typeof id === 'string') request.url += '?id=' + encodeURIComponent(id);
    try {await endpoint(request,response);}
    catch { if (!response.headersSent) reply(500,'text/plain','Fixture request failed'); else response.destroy(); }
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  return {origin:'http://127.0.0.1:' + server.address().port,requests,
    close:() => new Promise((resolve,reject) => server.close(error => error ? reject(error) : resolve())),
  };
}
if (process.argv[2] === '--serve') {
  const lab = await startReceiptLab();
  console.log('Open ' + lab.origin + ' in a browser. Use Ctrl+C to stop.');
}

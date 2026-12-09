import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import {workshopResults} from './warehouse-workshop.mjs';

const html = await readFile(new URL('./typeahead-combobox.html', import.meta.url));
const script = await readFile(new URL('./typeahead-combobox.mjs', import.meta.url));
const controller = await readFile(new URL('./cancelled-typeahead.mjs', import.meta.url));
const workshop = await readFile(new URL('./warehouse-workshop.html', import.meta.url));
const assets = new Map([
  ['/workshop',['text/html; charset=utf-8',workshop]],
  ['/', ['text/html; charset=utf-8', html]],
  ['/typeahead-combobox.mjs', ['text/javascript; charset=utf-8', script]],
  ['/cancelled-typeahead.mjs', ['text/javascript; charset=utf-8', controller]],
]);
const rows = ['Alpha', 'Alpine', 'Atlas', 'Boreal', 'Cedar'];

const server = createServer((request, response) => {
  if (request.method !== 'GET') return response.writeHead(405).end();
  const url = new URL(request.url, 'http://127.0.0.1');
  if (url.pathname === '/workshop/results') {
    const {status,body} = workshopResults(url.searchParams);
    return response.writeHead(status,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}).end(body);
  }
  if (url.pathname !== '/api/search') {
    const asset = assets.get(url.pathname);
    if (!asset) return response.writeHead(404).end();
    return response.writeHead(200, { 'Content-Type': asset[0], 'Cache-Control': 'no-store' }).end(asset[1]);
  }
  const q = url.searchParams.get('q')?.trim().toLowerCase();
  function reply(status, body) {
    response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      .end(JSON.stringify(body));
  }
  if (!q || q.length > 40) return reply(400, { error: 'Use a search from 1 to 40 characters.' });
  if (q === 'offline') return reply(503, { error: 'Synthetic service failure.' });
  if (q === 'a') {
    // The broader lookup is deliberately slower, to exercise actual request cancellation.
    const timer = setTimeout(() => reply(200, { items: rows.filter(name => name.toLowerCase().startsWith(q)) }), 1000);
    response.once('close', () => clearTimeout(timer));
    return;
  }
  return reply(200, { items: rows.filter(name => name.toLowerCase().startsWith(q)) });
});

server.listen(0, '127.0.0.1', () => console.log('http://127.0.0.1:' + server.address().port + '/'));

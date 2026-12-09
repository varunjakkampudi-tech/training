import { createServer } from 'node:http';
import { once } from 'node:events';
import { createInterface } from 'node:readline';

const initial = Object.freeze({revision: 'v1', stock: 12});
const updated = Object.freeze({revision: 'v2', stock: 7});
const html = `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Warehouse stock lab</title>
<h1>Warehouse stock</h1><p id="stock" role="status">Not checked</p>
<a href="/another-view">Another stock view</a><br>
<button type="button" id="refresh">Check stock</button>
<script defer src="/assets/stock-v1.js"></script></html>`;

// A versioned URL represents immutable bytes; production builds should use a content hash.
const script = `document.querySelector('#refresh').addEventListener('click', async event => {
  const button = event.currentTarget;
  const output = document.querySelector('#stock');
  button.disabled = true;
  performance.mark('stock:start');
  try {
    const response = await fetch('/stock', {cache: 'no-cache'});
    if (!response.ok) throw new Error('Stock response failed');
    const stock = await response.json();
    output.textContent = stock.stock + ' items (' + stock.revision + ')';
  } catch {
    output.textContent = 'Unable to check stock. Try again.';
  } finally {
    // Bound teaching data; a real collector would flush bounded samples instead.
    if (performance.getEntriesByName('stock:click-to-dom','measure').length >= 32) {
      performance.clearMeasures('stock:click-to-dom');
    }
    performance.measure('stock:click-to-dom', 'stock:start');
    performance.clearMarks('stock:start');
    button.disabled = false;
  }
});`;

export async function startStockLab() {
  let state = initial;
  const requests = [];
  const server = createServer((req,res) => {
    const route = req.url;
    const send = (status, headers, body = '') => {
      requests.push({route, status, validator: req.headers['if-none-match'] ?? null});
      res.writeHead(status, headers);
      res.end(body);
    };
    if (req.method !== 'GET') return send(405, {Allow:'GET','Cache-Control':'no-store'});
    if (route === '/' || route === '/another-view') {
      return send(200, {'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'},html);
    }
    if (route === '/assets/stock-v1.js') {
      return send(200, {'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'public, max-age=31536000, immutable'},script);
    }
    if (route === '/stock') {
      const etag = '"' + state.revision + '"';
      const headers = {ETag:etag,'Cache-Control':'no-cache'};
      // This fixture handles the exact single ETag sent by its browser client.
      if (req.headers['if-none-match'] === etag) return send(304, headers);
      return send(200, {...headers,'Content-Type':'application/json'},JSON.stringify(state));
    }
    return send(404, {'Cache-Control':'no-store'});
  });
  server.listen(0, '127.0.0.1');
  await once(server,'listening');
  return {
    origin:'http://127.0.0.1:' + server.address().port,
    requests,
    advanceStock:() => {state = updated;},
    close:() => new Promise((resolve,reject) => server.close(error => error ? reject(error) : resolve())),
  };
}

if (process.argv[2] === '--serve') {
  const lab = await startStockLab();
  console.log('Open ' + lab.origin + ' in a browser. Use Ctrl+C to stop.');
  if (process.stdin.isTTY) {
    console.log('After two checks, press Enter here to switch the fixture to v2.');
    const input = createInterface({input:process.stdin, output:process.stdout});
    input.once('line',() => {
      lab.advanceStock();
      console.log('Fixture now serves v2. Check stock again in the browser.');
      input.close();
    });
  }
}

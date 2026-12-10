import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

const page = `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Form intent lab</title>
<style>
body{margin:auto;padding:1rem;max-width:38rem;font:1rem/1.5 system-ui}
label,input{display:block}input,button{font:inherit;max-width:100%;margin-block:.4rem}
.actions{display:flex;flex-wrap:wrap;gap:.5rem}
:focus-visible{outline:3px solid #075bb3;outline-offset:2px}
</style>
<main><h1>Warehouse count preview</h1><p>Use only sample data. No confirmation is saved.</p>
<form method="post" action="/confirm">
<label for="warehouse">Warehouse code</label>
<input id="warehouse" name="warehouse" required pattern="[A-Z]{3}" aria-describedby="hint">
<p id="hint">Enter three uppercase letters, like ABC.</p>
<div class="actions">
<button type="submit" name="intent" value="preview" formaction="/preview" formmethod="get" formnovalidate>Preview count</button>
<button type="submit" name="intent" value="confirm">Confirm count</button>
</div></form></main></html>`;

export async function startIntentLab() {
  const server = createServer({ requestTimeout: 5000 }, async (req, res) => {
    const { pathname } = new URL(req.url, 'http://127.0.0.1');
    const respond = (status, body, type = 'text/plain') => {
      res.writeHead(status, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store' });
      res.end(body);
    };
    if (req.method === 'GET' && pathname === '/') return respond(200, page, 'text/html');
    if (req.method === 'GET' && pathname === '/preview') {
      return respond(200, 'Preview only. Nothing saved.');
    }
    if (req.method !== 'POST' || pathname !== '/confirm') return respond(404, 'Not found');
    if (!/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers['content-type'] ?? '')) {
      return respond(415, 'Use form encoding');
    }
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 1024) return respond(413, 'Too large');
        chunks.push(chunk);
      }
      const fields = new URLSearchParams(Buffer.concat(chunks).toString());
      const [warehouse] = fields.getAll('warehouse');
      if ([...fields].length !== 2 || fields.getAll('warehouse').length !== 1 ||
          fields.getAll('intent').length !== 1 || fields.get('intent') !== 'confirm' ||
          !/^[A-Z]{3}$/.test(warehouse ?? '')) {
        return respond(422, 'Enter a valid warehouse code and select Confirm.');
      }
      return respond(200, 'Confirmation accepted by the demonstration. No data persisted.');
    } catch {
      if (!res.destroyed) respond(400, 'Request incomplete');
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return { url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { url } = await startIntentLab();
  console.log(`Open ${url} (Ctrl+C to stop).`);
}

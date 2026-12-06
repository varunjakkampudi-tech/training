// Loopback HTML form: browser constraint checks are UX, not the server's contract.
import { once } from 'node:events';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const areas = ['setup', 'example', 'unspecified'];
const categories = ['bug', 'suggestion'];
const fields = ['area', 'category'];
const bodyLimit = 2048;
const safeChoice = (name, choices, input) => {
  const values = input.getAll(name);
  return values.length === 1 && choices.includes(values[0]) ? values[0] : '';
};

function page(title, content) {
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<link rel="stylesheet" href="/style.css"><main><h1>${title}</h1>${content}</main>`;
}

function options(values, selected) {
  return '<option value="">Choose one</option>' + values.map(value =>
    `<option value="${value}"${selected === value ? ' selected' : ''}>${value}</option>`,
  ).join('');
}

function form(error = '', area = '', category = '') {
  return page('Report a training issue', `
${error ? `<p role="alert">${error}</p>` : ''}
<form method="post" action="/feedback">
  <div class="controls">
    <div><label for="area">Lesson area</label><select id="area" name="area" required aria-describedby="area-help">${options(areas, area)}</select></div>
    <div><label for="category">Category</label><select id="category" name="category" required>${options(categories, category)}</select></div>
  </div>
  <p id="area-help" role="status">A bug needs an identified lesson area.</p>
  <button type="submit">Send report</button>
</form><script src="/enhance.js" defer></script>`);
}

const style = `* { box-sizing: border-box }
body { margin: 0; font: 1rem/1.5 system-ui, sans-serif; color: #182538; background: #f0f4fa }
main { max-width: 46rem; padding: 1rem; margin-inline: auto } h1 { line-height: 1.15 }
.controls { display: grid; gap: 1rem; grid-template-columns: minmax(0, 1fr) }
.controls > div { min-width: 0 } label { display: block }
select { width: 100%; min-width: 0 } select,button { font: inherit; min-height: 2.75rem }
:focus-visible { outline: 3px solid #843500; outline-offset: 2px }
@media (min-width: 600px) { .controls { grid-template-columns: repeat(2, minmax(0, 1fr)) } }`;

// The enhancement adds targeted guidance and a marker for the lab; it does not
// intercept submit, bypass native validation, or replace server validation.
const enhancement = `const area = document.querySelector('#area');
const category = document.querySelector('#category');
const help = document.querySelector('#area-help');
function update() {
  help.textContent = category.value === 'bug' && area.value === 'unspecified'
    ? 'Choose setup or example for a bug.'
    : 'A bug needs an identified lesson area.';
}
document.querySelector('form').addEventListener('change', update);
document.documentElement.dataset.enhanced = 'true';
update();`;

function send(response, status, type, body) {
  response.writeHead(status, {'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store'});
  response.end(body);
}

export async function startFormLab() {
  let writes = 0;
  const server = createServer((request, response) => {
    const { method, url } = request;
    if (method === 'GET' && url === '/') return send(response, 200, 'text/html', form());
    if (method === 'GET' && url === '/style.css') return send(response, 200, 'text/css', style);
    if (method === 'GET' && url === '/enhance.js') return send(response, 200, 'text/javascript', enhancement);
    if (method === 'GET' && url === '/thanks') return send(response, 200, 'text/html', page('Report received', '<p>This synthetic exercise does not retain a report.</p><a href="/">Send another</a>'));
    if (method !== 'POST' || url !== '/feedback') return send(response, 404, 'text/plain', 'Not found');
    if (request.headers['content-type']?.split(';')[0] !== 'application/x-www-form-urlencoded') {
      return send(response, 415, 'text/plain', 'Use HTML form encoding');
    }
    let size = 0;
    const chunks = [];
    request.on('data', chunk => {
      size += chunk.length;
      if (size <= bodyLimit) chunks.push(chunk);
    });
    request.on('error', () => response.destroy());
    request.on('end', () => {
      if (size > bodyLimit) return send(response, 413, 'text/plain', 'Form body too large');
      const input = new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
      const area = safeChoice('area', areas, input);
      const category = safeChoice('category', categories, input);
      if (!area || !category || ![...input.keys()].every(key => fields.includes(key))) {
        return send(response, 422, 'text/html', form('Choose a valid lesson area and category.', area, category));
      }
      if (category === 'bug' && area === 'unspecified') {
        return send(response, 422, 'text/html', form('Choose setup or example for a bug.', area, category));
      }
      writes++;
      response.writeHead(303, {'Location': '/thanks', 'Cache-Control': 'no-store'}).end();
    });
  });
  server.requestTimeout = 5000;
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    url: `http://127.0.0.1:${server.address().port}/`,
    writes: () => writes,
    close: () => new Promise((done, fail) => server.close(error => error ? fail(error) : done())),
  };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const server = await startFormLab();
  console.log(server.url);
}

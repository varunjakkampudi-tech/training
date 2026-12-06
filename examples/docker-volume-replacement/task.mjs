import { createServer } from 'node:http';
import { readFile, rename, writeFile } from 'node:fs/promises';

const record = '/data/ticket.txt';
const value = 'training-ticket-1';
const server = createServer(async (request, response) => {
  try {
    if (request.method === 'GET' && request.url === '/ready') {
      response.end(String(process.getuid()));
    } else if (request.method === 'GET' && request.url === '/record') {
      try {
        response.end(await readFile(record, 'utf8'));
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        response.writeHead(404).end('not yet written');
      }
    } else if (request.method === 'POST' && request.url === '/record') {
      await writeFile('/data/ticket.next', value);
      await rename('/data/ticket.next', record);
      response.writeHead(201).end(value);
    } else {
      response.writeHead(404).end();
    }
  } catch {
    response.writeHead(500).end('fixture operation failed');
  }
});
server.listen(18080, '127.0.0.1');
process.once('SIGTERM', () => {
  server.close(error => {
    console.log(error ? 'LAB_STOP_FAILED' : 'LAB_STOP_OK');
    process.exitCode = error ? 1 : 0;
  });
});

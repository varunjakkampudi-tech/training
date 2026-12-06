import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

const loopback = '127.0.0.1';

async function start(handler) {
  const server = createServer(handler);
  server.listen(0, loopback);
  await once(server, 'listening');
  return {
    url: `http://${loopback}:${server.address().port}`,
    close: () => new Promise((resolve, reject) =>
      server.close(error => error ? reject(error) : resolve())),
  };
}

function send(response, status, fields) {
  response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(fields));
}

function revision(name, isReady, hasTicket = () => true) {
  return start((request, response) => {
    const route = request.url;
    if (route === '/live') return send(response, 200, { revision: name });
    if (route === '/ready' || route === '/tickets/demo') {
      if (!isReady()) return send(response, 503, { revision: name, error: 'dependency not ready' });
      if (route === '/tickets/demo' && !hasTicket()) {
        return send(response, 404, { revision: name, error: 'ticket not found' });
      }
      return send(response, 200, route === '/ready' ? { revision: name } :
        { revision: name, ticket: 'demo' });
    }
    send(response, 404, { error: 'not found' });
  });
}

async function probe(url, path) {
  const response = await fetch(url + path, { signal: AbortSignal.timeout(2000) });
  return { ...await response.json(), status: response.status };
}

export async function runRolloutLab() {
  const started = [];
  async function remember(serverPromise) {
    const server = await serverPromise;
    started.push(server);
    return server;
  }
  try {
    const baseline = await remember(revision('stable', () => true));
    let dependencyReady = false;
    let ticketPresent = false;
    const candidate = await remember(revision('candidate', () => dependencyReady, () => ticketPresent));
    let serving = baseline;
    const router = await remember(start(async (request, response) => {
      if (request.url !== '/tickets/demo') return send(response, 404, { error: 'not found' });
      try {
        const { status, ...body } = await probe(serving.url, request.url);
        send(response, status, body);
      } catch {
        send(response, 502, { error: 'upstream request failed' });
      }
    }));
    const userRequest = () => probe(router.url, '/tickets/demo');
    async function evaluateCandidate() {
      const readiness = await probe(candidate.url, '/ready');
      const smoke = readiness.status === 200 ? await probe(candidate.url, '/tickets/demo') : null;
      if (smoke?.status === 200 && smoke.ticket === 'demo') serving = candidate;
      return { readiness, smoke };
    }
    const before = await userRequest();
    const alive = await probe(candidate.url, '/live');
    const { readiness: unhealthy } = await evaluateCandidate();
    const afterRejection = await userRequest();

    dependencyReady = true;
    const { readiness: recoveredReadiness, smoke: failedSmoke } = await evaluateCandidate();
    const afterSmokeRejection = await userRequest();
    ticketPresent = true;
    const { smoke: candidateSmoke } = await evaluateCandidate();
    const afterPromotion = await userRequest();

    // Deliberate local-only incident: this toy router does not continuously re-check readiness.
    dependencyReady = false;
    const afterRegression = await userRequest();
    serving = baseline;
    const afterRollback = await userRequest();
    return { before, alive, unhealthy, afterRejection, recoveredReadiness, candidateSmoke,
      failedSmoke, afterSmokeRejection, afterPromotion, afterRegression, afterRollback };
  } finally {
    await Promise.allSettled(started.reverse().map(server => server.close())).then(results => {
      const failures = results.filter(result => result.status === 'rejected');
      assert.equal(failures.length, 0, 'all loopback servers must close');
    });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(await runRolloutLab(), null, 2));
}

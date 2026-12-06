import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {setTimeout as delay} from 'node:timers/promises';

let healthy = true;
const notifications = [];
const fixture = createServer(async (request, response) => {
  if (request.method === 'GET' && request.url === '/metrics') {
    response.writeHead(200, {'Content-Type': 'text/plain; version=0.0.4'});
    return response.end('# TYPE training_checkout_healthy gauge\ntraining_checkout_healthy ' +
      Number(healthy) + '\n');
  }
  if (request.method !== 'POST' || request.url !== '/notifications') {
    return response.writeHead(404).end();
  }
  try {
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
      size += chunk.length;
      if (size > 65_536) throw new Error('Unexpected webhook size');
      chunks.push(chunk);
    }
    notifications.push(JSON.parse(Buffer.concat(chunks).toString('utf8')));
    response.writeHead(204).end();
  } catch {
    response.writeHead(400).end();
  }
});
const base = 'http://127.0.0.1:9090';
const request = url => fetch(url, {signal: AbortSignal.timeout(1500)});
const waitFor = async (label, probe, timeout = 20_000) => {
  const until = performance.now() + timeout;
  while (performance.now() < until) {
    let result;
    try { result = await probe(); } catch (error) {
      // Startup or transient fixture scheduling may precede a response.
      if (error instanceof assert.AssertionError) throw error;
    }
    if (result) return result;
    await delay(120);
  }
  throw new Error('Timed out waiting for ' + label);
};
const prom = async path => {
  const r = await request(base + '/api/v1/' + path);
  assert.ok(r.ok, 'Prometheus API failure: ' + r.status);
  const data = await r.json();
  assert.equal(data.status, 'success');
  return data.data;
};
const alert = async state => (await prom('alerts')).alerts.find(item =>
  item.labels.alertname === 'TrainingCheckoutUnhealthy' && item.state === state,
);
const healthySample = async value => {
  const query = await prom('query?query=training_checkout_healthy');
  return query.result.some(row => Number(row.value[1]) === value);
};
const received = status => notifications.find(item =>
  item.status === status &&
  item.groupLabels?.alertname === 'TrainingCheckoutUnhealthy',
);
const onlyTrainingAlert = event => {
  assert.equal(event.receiver, 'loopback');
  assert.equal(event.groupLabels.service, 'checkout');
  assert.equal(event.alerts.length, 1);
  assert.equal(event.alerts[0].labels.severity, 'training');
  assert.equal(event.alerts[0].labels.job, 'training-pipeline');
  assert.equal(event.alerts[0].status, event.status);
};

await new Promise((resolve, reject) => {
  fixture.once('error', reject);
  fixture.listen(18080, '127.0.0.1', resolve);
});
try {
  await waitFor('Alertmanager readiness', async () =>
    (await request('http://127.0.0.1:9093/-/ready')).ok);
  await waitFor('Prometheus readiness', async () => (await request(base + '/-/ready')).ok);
  await waitFor('healthy scrape', () => healthySample(1));
  assert.equal((await prom('alerts')).alerts.length, 0);
  assert.equal(notifications.length, 0);

  healthy = false;
  await waitFor('pending Prometheus rule', () => alert('pending'));
  assert.equal(notifications.length, 0, 'pending must not page');
  await waitFor('firing Prometheus rule', () => alert('firing'));
  const fired = await waitFor('firing webhook from Alertmanager', () => received('firing'));
  onlyTrainingAlert(fired);
  assert.equal(notifications.length, 1);

  healthy = true;
  await waitFor('recovered healthy scrape', () => healthySample(1));
  await waitFor('Prometheus rule inactive', async () => !(await alert('firing')));
  const resolved = await waitFor('resolved webhook from Alertmanager', () => received('resolved'));
  onlyTrainingAlert(resolved);
  assert.equal(resolved.groupKey, fired.groupKey);
  assert.deepEqual(notifications.map(item => item.status), ['firing', 'resolved']);
  console.log('PASS: healthy scrape -> pending (no webhook) -> firing webhook -> healthy scrape -> same-key resolved webhook.');
} finally {
  await new Promise(resolve => {
    fixture.close(resolve);
    fixture.closeAllConnections();
  });
}

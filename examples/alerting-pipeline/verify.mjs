import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {setTimeout as delay} from 'node:timers/promises';

const checkoutAlert = 'TrainingCheckoutUnhealthy';
const scrapeAlert = 'TrainingCheckoutScrapeFailed';
const canaryAlert = 'TrainingNotificationCanary';
const fixtureBase = 'http://127.0.0.1:18080';
let healthy = true;
let scrapeFails = false;
let canary = false;
const canaryRejections = [];
const notifications = [];
const attempts = [];
const fixture = createServer(async (request, response) => {
  if (request.method === 'GET' && request.url === '/checkout') {
    return response.writeHead(healthy ? 200 : 503).end();
  }
  if (request.method === 'GET' && request.url === '/metrics') {
    if (scrapeFails) return response.writeHead(503).end();
    response.writeHead(200, {'Content-Type': 'text/plain; version=0.0.4'});
    return response.end('# TYPE training_checkout_healthy gauge\ntraining_checkout_healthy ' +
      Number(healthy) + '\n# TYPE training_notification_canary gauge\ntraining_notification_canary ' +
      Number(canary) + '\n');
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
    const event = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (canaryRejections.length && event.status === 'firing' && event.groupLabels?.alertname === canaryAlert) {
      const code = canaryRejections.shift();
      attempts.push({event, code});
      return response.writeHead(code).end();
    }
    attempts.push({event, code: 204});
    notifications.push(event);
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
const alert = async (state, name = checkoutAlert) => (await prom('alerts')).alerts.find(item =>
  item.labels.alertname === name && item.state === state,
);
const sample = async (metric, value) => {
  const query = await prom('query?query=' + encodeURIComponent(metric));
  return query.result.some(row => Number(row.value[1]) === value);
};
const healthySample = value => sample('training_checkout_healthy', value);
const received = (status, name = checkoutAlert) => notifications.find(item =>
  item.status === status && item.groupLabels?.alertname === name,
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

  assert.equal((await request(fixtureBase + '/checkout')).status, 200);
  healthy = false;
  assert.equal((await request(fixtureBase + '/checkout')).status, 503);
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

  // Lose telemetry without changing what a checkout client receives.
  scrapeFails = true;
  await waitFor('scrape failure up=0', () => sample('up{job="training-pipeline"}', 0));
  assert.equal((await request(fixtureBase + '/checkout')).status, 200);
  assert.equal((await prom('query?query=training_checkout_healthy')).result.length, 0,
    'missing gauge must not be interpreted as a value of zero');
  await waitFor('firing scrape alert', () => alert('firing', scrapeAlert));
  const scrapeFired = await waitFor('accepted scrape alert', () => received('firing', scrapeAlert));
  onlyTrainingAlert(scrapeFired);
  assert.equal((await request(fixtureBase + '/checkout')).status, 200);
  assert.equal(await alert('firing'), undefined);
  scrapeFails = false;
  await waitFor('restored scrape and healthy gauge', async () =>
    await sample('up{job="training-pipeline"}', 1) && await healthySample(1));
  const scrapeResolved = await waitFor('accepted scrape recovery', () => received('resolved', scrapeAlert));
  assert.equal(scrapeResolved.groupKey, scrapeFired.groupKey);
  assert.ok(!notifications.slice(2).some(item => item.groupLabels?.alertname === checkoutAlert));
  console.log('PASS: /metrics 503 -> up=0 and gauge absent while checkout HTTP 200 -> scrape-only alert -> same-key recovery.');

  // Canary pages on purpose; checkout and telemetry stay healthy.
  const canaryAttempts = () => attempts.filter(item => item.event.groupLabels.alertname === canaryAlert);
  const assertHealthy = async () => {
    assert.ok(await sample('up{job="training-pipeline"}', 1));
    assert.ok(await healthySample(1));
    assert.equal((await request(fixtureBase + '/checkout')).status, 200);
    assert.equal(await alert('firing'), undefined);
    assert.equal(await alert('firing', scrapeAlert), undefined);
    assert.ok(await alert('firing', canaryAlert));
  };
  canaryRejections.push(503, 504);
  canary = true;
  await waitFor('firing independent notification canary', () => alert('firing', canaryAlert));
  const retried = await waitFor('accepted firing retry after two 5xx responses',
    () => received('firing', canaryAlert), 30_000);
  const rejectedAndAccepted = canaryAttempts();
  assert.deepEqual(rejectedAndAccepted.map(item => item.code), [503, 504, 204],
    'Require two unacknowledged deliveries before the first accepted firing');
  onlyTrainingAlert(retried);
  assert.ok(retried.alerts[0].fingerprint);
  for (const {event} of rejectedAndAccepted) {
    assert.equal(event.status, 'firing');
    assert.equal(event.groupKey, retried.groupKey);
    assert.equal(event.alerts[0].fingerprint, retried.alerts[0].fingerprint);
  }
  await assertHealthy();
  // More than two configured group intervals but less than the 60s repeat interval.
  await delay(4_300);
  await assertHealthy();
  assert.deepEqual(canaryAttempts().map(item => item.code), [503, 504, 204],
    'No additional firing attempt expected in this short post-ack window');
  canary = false;
  const canaryResolved = await waitFor('canary recovery', () => received('resolved', canaryAlert));
  assert.equal(canaryResolved.groupKey, retried.groupKey);
  assert.deepEqual(canaryAttempts().map(({code, event}) => [code, event.status]),
    [[503, 'firing'], [504, 'firing'], [204, 'firing'], [204, 'resolved']]);
  assert.deepEqual(notifications.map(item => [item.groupLabels.alertname, item.status]),
    [checkoutAlert, scrapeAlert, canaryAlert].flatMap(name => [[name, 'firing'], [name, 'resolved']]));
  console.log('PASS: healthy checkout and scrape, canary webhook 503 -> 504 -> same-identity 204, no early duplicate attempt, resolved 204.');
} finally {
  await new Promise(resolve => {
    fixture.close(resolve);
    fixture.closeAllConnections();
  });
}

import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';

const notifications = [];
const inbox = createServer(async (request, response) => {
  if (request.method !== 'POST' || request.url !== '/notifications') {
    response.writeHead(404).end();
    return;
  }
  try {
    let body = '';
    for await (const chunk of request) {
      body += chunk;
      if (body.length > 65_536) throw new Error('Unexpected webhook size');
    }
    notifications.push(JSON.parse(body));
    response.writeHead(204).end();
  } catch {
    response.writeHead(400).end();
  }
});
const manager = 'http://127.0.0.1:9093';
const waitFor = async (name, predicate, limit = 18_000) => {
  const until = performance.now() + limit;
  while (performance.now() < until) {
    if (await predicate()) return;
    await delay(150);
  }
  throw new Error('Timed out waiting for ' + name);
};
const request = (path, options) => fetch(manager + path, {
  ...options,
  signal: AbortSignal.timeout(2_000),
});
const post = async (alerts) => {
  const response = await request('/api/v2/alerts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(alerts),
  });
  assert.ok(response.ok, 'Alertmanager rejected fixture: ' + await response.text());
};

try {
  await new Promise(resolve => inbox.listen(18080, '127.0.0.1', resolve));
  await waitFor('Alertmanager readiness', async () => {
    try { return (await request('/-/ready')).ok; }
    catch { return false; }
  });
  const activeInstances = async () => {
    const response = await request('/api/v2/alerts');
    assert.ok(response.ok, 'Could not inspect active alerts');
    const rows = await response.json();
    return rows.filter(alert =>
      alert.labels.alertname === 'SyntheticCheckoutError' &&
      alert.labels.service === 'checkout' && Date.parse(alert.endsAt) > Date.now(),
    ).map(alert => alert.labels.instance).sort();
  };
  const now = Date.now();
  const active = ['checkout-a', 'checkout-b'].map(instance => ({
    labels: { alertname: 'SyntheticCheckoutError', service: 'checkout', instance },
    annotations: { summary: 'Local training fixture' },
    startsAt: new Date(now).toISOString(),
    endsAt: new Date(now + 120_000).toISOString(),
  }));
  await post(active);
  await waitFor('both alerts active before evaluating delivery', async () =>
    JSON.stringify(await activeInstances()) === JSON.stringify(['checkout-a', 'checkout-b']),
  );
  await waitFor('one grouped firing webhook', () => notifications.length > 0);
  const firing = notifications[0];
  const instances = group => group.alerts.map(alert => alert.labels.instance).sort();
  assert.equal(firing.status, 'firing');
  assert.equal(firing.receiver, 'loopback');
  assert.deepEqual(firing.groupLabels, { alertname: 'SyntheticCheckoutError', service: 'checkout' });
  assert.deepEqual(instances(firing), ['checkout-a', 'checkout-b']);

  await post(active);
  await delay(4800); // More than two group intervals, less than the repeat interval.
  assert.equal(notifications.length, 1, 'Refreshing identical alerts must not send a new notification');

  const endAlert = alert => post([{
    ...alert,
    endsAt: new Date(Date.now() - 100).toISOString(),
  }]);

  await endAlert(active[0]);
  await waitFor('only checkout-b to remain active', async () =>
    JSON.stringify(await activeInstances()) === JSON.stringify(['checkout-b']),
  );
  await delay(2500); // Observe one full group interval before resolving the second member.
  assert.deepEqual(await activeInstances(), ['checkout-b']);
  assert.ok(notifications.slice(1).every(event => event.status !== 'resolved'),
    'The group must not resolve while checkout-b remains active');

  await endAlert(active[1]);
  await waitFor('no active checkout alerts', async () => (await activeInstances()).length === 0);
  await waitFor('same-key resolved webhook', () => notifications.some(event =>
    event.groupKey === firing.groupKey && event.status === 'resolved',
  ));
  const recovered = notifications.find(event => event.status === 'resolved');
  assert.equal(recovered.groupKey, firing.groupKey);
  assert.ok(recovered.alerts.length > 0);
  assert.ok(recovered.alerts.every(alert =>
    alert.status === 'resolved' && ['checkout-a', 'checkout-b'].includes(alert.labels.instance),
  ), 'Resolved payload must contain only resolved members of this fixture');
  console.log('PASS: grouped firing, refresh deduplication, staggered recovery, and same-key resolution.');
} finally {
  inbox.closeAllConnections();
  await new Promise(resolve => inbox.close(resolve));
}

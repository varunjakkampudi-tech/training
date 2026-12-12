import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareLogMetricViews } from './gcp-log-metric-scope.mjs';

const bucket = { name: 'projects/central/locations/global/buckets/checkout', project: 'central' };
const scope = {
  project: 'app', bucket, monitoredProjects: ['app', 'central'],
  metricCreatedAt: 100, start: 90, end: 120,
};

const event = (id, attrs = {}) => ({
  id, eventAt: 105, receivedAt: 106, resourceType: 'cloud_run_revision',
  service: 'checkout', event: 'inventory_timeout',
  routerProjects: ['app', 'central'], storedIn: [bucket.name], ...attrs,
});

const entries = [
  event('historic', { eventAt: 96, receivedAt: 97 }),
  event('excluded-from-bucket', { routerProjects: ['app'], storedIn: [] }),
  event('forwarded'),
  event('other-project', { routerProjects: ['other-app', 'central'] }),
  event('late-but-newly-received', { eventAt: 98, receivedAt: 109 }),
  event('other-service', { service: 'billing' }),
  event('other-event', { event: 'inventory_restored' }),
  event('other-resource', { resourceType: 'global' }),
  event('exclusive-end', { eventAt: 120, receivedAt: 121 }),
];

test('separates stored, source-router, and destination-bucket populations', () => {
  assert.deepEqual(compareLogMetricViews(entries, scope), {
    storedLogIds: ['historic', 'forwarded', 'other-project', 'late-but-newly-received'],
    projectMetricIds: ['excluded-from-bucket', 'forwarded', 'late-but-newly-received'],
    bucketMetricIds: ['forwarded', 'other-project', 'late-but-newly-received'],
  });
});

test('a metric scope limits visibility without changing storage observations', () => {
  const both = compareLogMetricViews(entries, scope);
  assert.deepEqual(compareLogMetricViews(entries, { ...scope, monitoredProjects: ['app'] }), {
    ...both, bucketMetricIds: null,
  });
  assert.deepEqual(compareLogMetricViews(entries, { ...scope, monitoredProjects: ['central'] }), {
    ...both, projectMetricIds: null,
  });
});

test('known empty population and unavailable metric are different', () => {
  assert.deepEqual(compareLogMetricViews([], { ...scope, monitoredProjects: ['app'] }), {
    storedLogIds: [], projectMetricIds: [], bucketMetricIds: null,
  });
});

test('window selection uses event time and creation eligibility uses receive time', () => {
  assert.deepEqual(compareLogMetricViews([
    event('inclusive-start', { eventAt: 90, receivedAt: 122 }),
    event('before-window', { eventAt: 89, receivedAt: 111 }),
    event('pre-creation', { eventAt: 92, receivedAt: 99 }),
  ], scope), {
    storedLogIds: ['inclusive-start', 'pre-creation'],
    projectMetricIds: ['inclusive-start'],
    bucketMetricIds: ['inclusive-start'],
  });
  assert.throws(() => compareLogMetricViews(entries, { ...scope, start: scope.end }), RangeError);
});

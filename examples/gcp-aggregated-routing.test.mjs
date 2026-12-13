// Offline routing worksheet, not a Cloud Logging service emulator.
import assert from 'node:assert/strict';
import test from 'node:test';

function route(entry, { intercept }) {
  const routes = [];
  const centralMatch = entry.kind === 'request' || entry.kind === 'admin-activity';
  const centralExcluded = entry.source === 'observability' || entry.syntheticProbe;
  const forwarded = centralMatch && !centralExcluded;
  if (forwarded) {
    // Destination is a project: a custom sink there writes this log bucket.
    routes.push('observability:central-bucket');
  }
  // The origin project _Required sink is not intercepted.
  if (entry.kind === 'admin-activity') routes.push(`${entry.source}:_Required`);
  if (!intercept || !forwarded) {
    // This worksheet's origin _Default sink is configured for operational logs only.
    if (entry.kind !== 'admin-activity') routes.push(`${entry.source}:_Default`);
  }
  return routes;
}

const cases = [
  {
    name: 'matched request stays visible in both projects before interception',
    entry: { kind: 'request', source: 'checkout' },
    expected: { observe: ['observability:central-bucket', 'checkout:_Default'],
      intercept: ['observability:central-bucket'] },
  },
  {
    name: 'excluded synthetic probe still reaches the origin project',
    entry: { kind: 'request', source: 'checkout', syntheticProbe: true },
    expected: { observe: ['checkout:_Default'], intercept: ['checkout:_Default'] },
  },
  {
    name: 'unmatched app message still reaches the origin project',
    entry: { kind: 'app', source: 'checkout' },
    expected: { observe: ['checkout:_Default'], intercept: ['checkout:_Default'] },
  },
  {
    name: 'matched Admin Activity is stored centrally and in origin _Required',
    entry: { kind: 'admin-activity', source: 'checkout' },
    expected: { observe: ['observability:central-bucket', 'checkout:_Required'],
      intercept: ['observability:central-bucket', 'checkout:_Required'] },
  },
  {
    name: 'central project origin exclusion prevents self-forwarding',
    entry: { kind: 'request', source: 'observability' },
    expected: { observe: ['observability:_Default'], intercept: ['observability:_Default'] },
  },
];

for (const { name, entry, expected } of cases) {
  test(name, () => {
    assert.deepEqual(route(entry, { intercept: false }), expected.observe);
    assert.deepEqual(route(entry, { intercept: true }), expected.intercept);
  });
}

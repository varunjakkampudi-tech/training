import assert from 'node:assert/strict';
import test from 'node:test';

// Input consists of one nominated service's aligned, closed request window.
// null = missing point; 0 = observed zero. The dependency-free worksheet
// deliberately does not emulate Cloud Monitoring or page anyone.
function triage({requests, failures, probe}) {
  if (!['pass', 'fail', 'missing'].includes(probe)) throw new TypeError('Unknown probe status');
  for (const count of [requests, failures]) {
    if (count !== null && (!Number.isSafeInteger(count) || count < 0)) {
      throw new RangeError('Expected a count or null');
    }
  }
  if (requests !== null && failures !== null && failures > requests) {
    throw new RangeError('More failures than requests in the window');
  }
  // A measured absence of requests explains the undefined ratio even when the
  // failure series emits no point. Do not infer a zero failure count.
  const traffic = requests === 0 ? 'no requests'
    : requests === null || failures === null ? 'missing telemetry' : 'measured';
  return {traffic, errorRatio: traffic === 'measured' ? failures / requests : null, probe};
}

test('an observed zero-error ratio is not the same as zero traffic', () => {
  assert.deepEqual(triage({requests: 200, failures: 0, probe: 'pass'}),
    {traffic: 'measured', errorRatio: 0, probe: 'pass'});
  assert.deepEqual(triage({requests: 0, failures: null, probe: 'pass'}),
    {traffic: 'no requests', errorRatio: null, probe: 'pass'});
});

test('missing telemetry does not overwrite independent probe evidence', () => {
  assert.deepEqual(triage({requests: null, failures: null, probe: 'fail'}),
    {traffic: 'missing telemetry', errorRatio: null, probe: 'fail'});
  assert.deepEqual(triage({requests: 200, failures: null, probe: 'missing'}),
    {traffic: 'missing telemetry', errorRatio: null, probe: 'missing'});
});

test('a passing probe can coexist with measured customer errors', () => {
  assert.deepEqual(triage({requests: 200, failures: 4, probe: 'pass'}),
    {traffic: 'measured', errorRatio: 0.02, probe: 'pass'});
});

test('an inconsistent count or probe cannot become a health verdict', () => {
  for (const [requests, failures] of [[0, 1], [25, 26], [-1, 0], [25, 0.25], [25, NaN]]) {
    assert.throws(() => triage({requests, failures, probe: 'pass'}), RangeError);
  }
  assert.throws(() => triage({requests: 25, failures: 0, probe: 'unknown'}), TypeError);
});

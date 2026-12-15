import test from 'node:test';
import assert from 'node:assert/strict';

// UTC seconds in a synthetic incident; reception is only a visibility proxy.
const logs = [
  { id: 'before', timestamp: 59, receiveTimestamp: 63 },
  { id: 'start', timestamp: 60, receiveTimestamp: 61 },
  { id: 'delayed', timestamp: 100, receiveTimestamp: 127 },
  { id: 'next-window', timestamp: 120, receiveTimestamp: 121 },
];

function incidentEvents(entries, start, end, cutoff) {
  return entries.filter(({ timestamp, receiveTimestamp }) =>
    timestamp >= start && timestamp < end && receiveTimestamp <= cutoff,
  ).map(({ id }) => id);
}

test('initial incident view is incomplete before late reception', () => {
  assert.deepEqual(incidentEvents(logs, 60, 120, 121), ['start']);
});
test('rerun the same event window to see the delayed event', () => {
  assert.deepEqual(incidentEvents(logs, 60, 120, 127), ['start', 'delayed']);
});
test('adjacent event windows do not count the boundary twice', () => {
  assert.deepEqual(incidentEvents(logs, 120, 180, 127), ['next-window']);
});

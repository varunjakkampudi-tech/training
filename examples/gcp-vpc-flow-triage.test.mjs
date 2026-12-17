import assert from 'node:assert/strict';
import {test} from 'node:test';
import {summarizeFlows} from './gcp-vpc-flow-triage.mjs';

const start = '2026-02-03T10:00:00.000Z';
const end = '2026-02-03T10:10:00.000Z';
const filter = {start, end, source:'10.20.0.8', destination:'10.30.0.12', action:'DENIED'};
const flow = (overrides={}) => ({
  startTime:'2026-02-03T10:04:00.000Z', endTime:'2026-02-03T10:04:05.000Z',
  connection:{srcIp:'10.20.0.8',destIp:'10.30.0.12',protocol:6,srcPort:43120,destPort:443},
  disposition:'DENIED', bytesSent:0, packetsSent:3, reportingInstance:'vm-app-a', aggregationInterval:'INTERVAL_5_SEC', ...overrides,
});

test('finds denied dependency flows and retains tuple and aggregation evidence', () => {
  const records = [flow(), flow({startTime:'2026-02-03T10:05:00.000Z',endTime:'2026-02-03T10:05:05.000Z',reportingInstance:'vm-app-b'}), flow({disposition:'ALLOWED'}), flow({connection:{...flow().connection,destIp:'10.30.0.13'}})];
  assert.deepEqual(summarizeFlows(records, filter), [
    {startTime:'2026-02-03T10:04:00.000Z',endTime:'2026-02-03T10:04:05.000Z',source:'10.20.0.8',destination:'10.30.0.12',protocol:6,sourcePort:43120,destinationPort:443,disposition:'DENIED',bytesSent:0,packetsSent:3,reportingInstance:'vm-app-a',aggregationInterval:'INTERVAL_5_SEC'},
    {startTime:'2026-02-03T10:05:00.000Z',endTime:'2026-02-03T10:05:05.000Z',source:'10.20.0.8',destination:'10.30.0.12',protocol:6,sourcePort:43120,destinationPort:443,disposition:'DENIED',bytesSent:0,packetsSent:3,reportingInstance:'vm-app-b',aggregationInterval:'INTERVAL_5_SEC'},
  ]);
});

test('keeps half-open time bounds and does not turn an empty result into proof of no traffic', () => {
  assert.equal(summarizeFlows([flow({startTime:start}),flow({startTime:end})],filter).length,1);
  assert.deepEqual(summarizeFlows([],filter),[]);
});

test('rejects missing scope and invalid windows', () => {
  assert.throws(() => summarizeFlows([], {...filter,source:''}), TypeError);
  assert.throws(() => summarizeFlows([], {...filter,end:start}), TypeError);
});

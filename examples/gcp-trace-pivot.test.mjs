import assert from 'node:assert/strict';
import { test } from 'node:test';
import { traceTimeline } from './gcp-trace-pivot.mjs';

const trace = 'projects/training-observe-demo/traces/00000000000000000000000000000006';
const other = 'projects/training-observe-demo/traces/00000000000000000000000000000007';
const start = '2026-01-02T04:04:00.000Z';
const end = '2026-01-02T04:05:00.000Z';
const requestLog = 'projects/training-observe-demo/logs/run.googleapis.com%2Frequests';
const stdout = 'projects/training-observe-demo/logs/run.googleapis.com%2Fstdout';
const checkout = {type:'cloud_run_revision',labels:{service_name:'synthetic-checkout',revision_name:'candidate'}};
const inventory = {type:'cloud_run_revision',labels:{service_name:'synthetic-inventory',revision_name:'stable'}};
const checkoutRequest = Object.freeze({
  timestamp:'2026-01-02T04:04:00.000Z', trace, traceSampled:false, resource:checkout,
  spanId:'000000000000004a', logName:requestLog, httpRequest:{status:504},
});
const inventoryEvent = Object.freeze({
  timestamp:'2026-01-02T04:04:00.070Z', trace, traceSampled:false, resource:inventory,
  spanId:'000000000000004b', logName:stdout, jsonPayload:{event:'inventory_deadline'},
});
const inventoryNoise = {...inventoryEvent, trace:other};
const noTrace = {...inventoryEvent, trace:undefined};
const atEnd = {...inventoryEvent, timestamp:end};
const outsideResource = {...inventoryEvent, resource:{type:'global'}};
const scope = {trace, start, end};

test('recovers two correlated entries even when the trace was not sampled', () => {
  const entries = Object.freeze([inventoryEvent, inventoryNoise, checkoutRequest, noTrace, atEnd, outsideResource]);
  assert.deepEqual(traceTimeline(entries, scope), [checkoutRequest, inventoryEvent]);
  assert.equal(entries[0], inventoryEvent, 'sorting did not mutate the export');
  assert.notEqual(checkoutRequest.spanId, inventoryEvent.spanId);
  assert.equal(inventoryEvent.traceSampled, false);
});

test('retaining the request-only filters hides the related application event', () => {
  for (const incompleteExport of [
    [checkoutRequest, inventoryEvent].filter(x => x.resource.labels.service_name === 'synthetic-checkout'),
    [checkoutRequest, inventoryEvent].filter(x => x.logName === requestLog),
  ]) {
    assert.deepEqual(traceTimeline(incompleteExport, scope), [checkoutRequest]);
  }
  assert.deepEqual(traceTimeline([inventoryNoise], scope), []);
});

test('rejects invalid time windows and cannot correlate an absent stored trace', () => {
  assert.throws(() => traceTimeline([], {...scope, end:start}), TypeError);
  assert.throws(() => traceTimeline([], {...scope, trace:undefined}), TypeError);
  assert.throws(() => traceTimeline([], {...scope, start:'not a timestamp'}), TypeError);
});

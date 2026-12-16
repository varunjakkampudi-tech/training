import assert from 'node:assert/strict';
import {test} from 'node:test';
import {analyzeSyntheticLogExport} from './gcp-log-export-analytics.mjs';

const scope={project:'training-observe-demo',service:'synthetic-checkout',start:'2026-02-03T10:00:00Z',end:'2026-02-03T10:10:00Z'};
const row=(insertId,attrs={})=>({project:scope.project,service:scope.service,kind:'request',timestamp:'2026-02-03T10:04:00Z',receiveTimestamp:'2026-02-03T10:04:02Z',revision:'candidate',status:500,insertId,...attrs});

test('separates raw export rows from distinct log-entry identities and revision errors',()=>{
  assert.deepEqual(analyzeSyntheticLogExport([
    row('entry-1'),row('entry-1'),row('entry-2',{status:200}),row('entry-stable',{revision:'stable',status:200}),
    row('other-project',{project:'other-project'}),row('other-service',{service:'billing'}),
    row('at-end',{timestamp:scope.end}),row(null,{status:503}),row(null,{status:503}),
  ],scope),{
    rawRows:6,distinctEntryKeys:5,duplicateRows:1,conflictingIdentities:0,
    byRevision:[
      {revision:'candidate',rawRows:5,distinctEntryKeys:4,raw5xx:4,distinct5xx:3},
      {revision:'stable',rawRows:1,distinctEntryKeys:1,raw5xx:0,distinct5xx:0},
    ],
  });
});

test('flags a repeated identity whose revision or status differs instead of hiding the conflict',()=>{
  const result=analyzeSyntheticLogExport([
    row('same'),row('same',{revision:'stable',status:200}),
  ],scope);
  assert.equal(result.distinctEntryKeys,1);
  assert.equal(result.duplicateRows,1);
  assert.equal(result.conflictingIdentities,1);
});

test('uses event timestamp with a half-open interval and rejects invalid scope or rows',()=>{
  assert.equal(analyzeSyntheticLogExport([row('start',{timestamp:scope.start}),row('before',{timestamp:'2026-02-03T09:59:59Z'})],scope).rawRows,1);
  assert.throws(()=>analyzeSyntheticLogExport([],{...scope,end:scope.start}),TypeError);
  assert.throws(()=>analyzeSyntheticLogExport([row('bad',{status:700})],scope),TypeError);
  assert.throws(()=>analyzeSyntheticLogExport(Array(20_001).fill(row('x')),scope),RangeError);
});

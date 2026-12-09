import assert from 'node:assert/strict';
import {test} from 'node:test';
import {collectSyntheticIncident,runSyntheticIncident,summarizeIncident} from './gcp-observability-lab.mjs';

test('local HTTP incident identifies the failing revision, relevant traces and reproduced recovery',async()=>{
  const {byRevision,incidentTraces}=await runSyntheticIncident();
  assert.deepEqual(byRevision,[
    {revision:'candidate',requests:4,errors5xx:2,client4xx:1,errorFraction:.5,p95Ms:2150},
    {revision:'recovered',requests:4,errors5xx:0,client4xx:0,errorFraction:0,p95Ms:120},
    {revision:'stable',requests:4,errors5xx:0,client4xx:0,errorFraction:0,p95Ms:130},
  ]);
  assert.equal(incidentTraces.length,2);
  for(const trace of incidentTraces){
    assert.equal(trace.revision,'candidate');
    assert.equal(trace.status,504);
    assert.deepEqual(trace.related,[{event:'dependency_timeout',dependency:'inventory'}]);
  }
});

test('scope, time bounds, exact duplicate handling and trace/revision joining stay independent',async()=>{
  const rows=await collectSyntheticIncident();
  const baseline=summarizeIncident(rows);
  const failed=rows.find(row=>row.httpRequest?.status===504);
  const event=rows.find(row=>row.trace===failed.trace && row.jsonPayload);
  const cross={...event,insertId:'wrong-revision',resource:{...event.resource,
    labels:{...event.resource.labels,revision_name:'stable'}}};
  const other={...failed,insertId:'wrong-service',resource:{...failed.resource,
    labels:{...failed.resource.labels,service_name:'synthetic-unrelated'}}};
  const later={...failed,insertId:'right-edge',timestamp:'2026-01-02T04:10:00.000Z'};
  const earlier={...failed,insertId:'before-edge',timestamp:'2026-01-02T03:59:59.999Z'};
  const enriched={...event,jsonPayload:{...event.jsonPayload,freeText:'private synthetic value'}};
  const lateSameTrace={...event,insertId:'late-clue',timestamp:'2026-01-02T04:00:15.000Z'};
  const staleSameTrace={...event,insertId:'old-clue',timestamp:'2026-01-02T04:00:01.000Z'};
  assert.deepEqual(summarizeIncident([cross,other,earlier,...rows,later,failed,enriched,lateSameTrace,staleSameTrace]),baseline);
  assert.ok(!JSON.stringify(baseline).includes('private synthetic value'));
  assert.throws(()=>summarizeIncident([...rows,{...failed,httpRequest:{...failed.httpRequest,status:200}}]),
    /Conflicting observation identity/u);
  assert.throws(()=>summarizeIncident([{...failed,httpRequest:{...failed.httpRequest,latency:'2ms'}}]),
    /duration format/u);
});

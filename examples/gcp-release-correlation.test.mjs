import assert from 'node:assert/strict';
import {test} from 'node:test';
import {analyzeReleaseCorrelation,fixture} from './gcp-release-correlation.mjs';

test('grouped exceptions and request-derived errors have distinct denominators',()=>{
  const result=analyzeReleaseCorrelation();
  assert.deepEqual(result.byRevision,[
    {revision:'candidate',attempts:3,errors5xx:2,errorFraction:2/3},
    {revision:'recovered',attempts:1,errors5xx:0,errorFraction:0},
    {revision:'stable',attempts:1,errors5xx:0,errorFraction:0},
  ]);
  assert.deepEqual(result.exceptionGroups.find(group=>group.revision==='candidate'&&group.fingerprint==='TypeError: inventory unavailable'),
    {revision:'candidate',fingerprint:'TypeError: inventory unavailable',occurrences:2});
});

test('known attempt mapping rejects same-trace lookalikes across attempts and revisions',()=>{
  const rows=analyzeReleaseCorrelation().associations;
  assert.deepEqual(rows.map(({eventId,association})=>[eventId,association]),[
    ['e-c1','matched'],['e-c2','matched'],['e-lookalike','trace_mismatch'],
    ['e-revision-mismatch','revision_mismatch'],['e-trace-mismatch','trace_mismatch'],
    ['e-unknown-attempt','unknown_attempt'],
  ]);
  const candidateIncident=rows.filter(row=>row.attempt==='c-1'&&row.association==='matched');
  assert.deepEqual(candidateIncident.map(row=>row.eventId),['e-c1']);
  assert.deepEqual(rows.find(row=>row.eventId==='e-c1').verifiedRequestEvidence,
    {status:500,traceSampling:'sampled',requestObservationAt:180_000});
  assert.equal(rows.find(row=>row.eventId==='e-c1').timeRelation,'within_synthetic_bounds');
  assert.deepEqual(rows.find(row=>row.eventId==='e-c2').verifiedRequestEvidence,
    {status:500,traceSampling:'no_sample',requestObservationAt:240_000});
  const lookalike=rows.find(row=>row.eventId==='e-lookalike');
  assert.equal(lookalike.verifiedRequestEvidence,null);
  assert.equal(lookalike.candidateRequestEvidence.observedRequestStatus,200);
  assert.equal(lookalike.candidateRequestEvidence.classification,'rejected_candidate');
  assert.equal(rows.find(row=>row.eventId==='e-unknown-attempt').candidateRequestEvidence,null);
});

test('mismatch candidates never become verified status or sampling fields',()=>{
  const rows=analyzeReleaseCorrelation().associations;
  for(const eventId of ['e-revision-mismatch','e-trace-mismatch']) {
    const row=rows.find(item=>item.eventId===eventId);
    assert.equal(row.timeRelation,'outside_synthetic_bounds');
    assert.equal(row.verifiedRequestEvidence,null);
    assert.equal(row.candidateRequestEvidence.classification,'rejected_candidate');
    assert.equal(row.candidateRequestEvidence.observedRequestStatus,500);
    assert.equal(row.candidateRequestEvidence.observedTraceSampling,'sampled');
    assert.equal(Object.hasOwn(row,'requestStatus'),false);
    assert.equal(Object.hasOwn(row,'traceState'),false);
  }
  const request={...fixture.find(row=>row.kind==='request'&&row.attempt==='c-1')};
  delete request.attemptStartAt;
  delete request.attemptEndAt;
  const mismatch=fixture.find(row=>row.eventId==='e-trace-mismatch');
  const noBounds=analyzeReleaseCorrelation([request,mismatch]).associations[0];
  assert.equal(noBounds.association,'trace_mismatch');
  assert.equal(noBounds.timeRelation,'unknown_bounds');
  assert.equal(noBounds.candidateRequestEvidence.classification,'rejected_candidate');
  assert.equal(noBounds.candidateRequestEvidence.reason,'trace_mismatch');
  assert.equal(noBounds.verifiedRequestEvidence,null);
});

test('an exception outside explicit synthetic attempt bounds stays an unverified candidate',()=>{
  const request=fixture.find(row=>row.kind==='request'&&row.attempt==='c-1');
  const exception={...fixture.find(row=>row.eventId==='e-c1'),at:120_000,eventId:'e-before-attempt',fingerprint:'Synthetic earlier exception'};
  assert.equal(request.at-exception.at,60_000);
  const row=analyzeReleaseCorrelation([request,exception]).associations[0];
  assert.equal(row.association,'outside_attempt_bounds');
  assert.equal(row.timeRelation,'outside_synthetic_bounds');
  assert.equal(row.verifiedRequestEvidence,null);
  assert.equal(row.candidateRequestEvidence.classification,'rejected_candidate');
  assert.equal(row.candidateRequestEvidence.observedRequestStatus,500);
});

test('missing synthetic attempt bounds preserve time uncertainty instead of verifying evidence',()=>{
  const request={...fixture.find(row=>row.kind==='request'&&row.attempt==='c-1')};
  delete request.attemptStartAt;
  delete request.attemptEndAt;
  const exception=fixture.find(row=>row.eventId==='e-c1');
  const row=analyzeReleaseCorrelation([request,exception]).associations[0];
  assert.equal(row.association,'matched');
  assert.equal(row.timeRelation,'unknown_bounds');
  assert.equal(row.verifiedRequestEvidence,null);
  assert.equal(row.candidateRequestEvidence.classification,'time_unverified_candidate');
});

test('deployment correlation is same-revision and no later than the event',()=>{
  const rows=analyzeReleaseCorrelation().associations;
  assert.equal(rows.find(row=>row.eventId==='e-c1').deployment.release,'sha-candidate');
  assert.equal(rows.find(row=>row.eventId==='e-c2').deployment.release,'sha-candidate');
  assert.equal(rows.find(row=>row.eventId==='e-unknown-attempt').deployment.release,'sha-candidate');
});

test('scope, half-open interval, unknown trace and malformed identities stay explicit',()=>{
  const edge={...fixture[2],at:600_000,eventId:'edge-event',kind:'exception',attempt:'c-1',fingerprint:'edge'};
  assert.deepEqual(analyzeReleaseCorrelation([edge]).associations,[]);
  const missingTrace={...fixture.find(row=>row.attempt==='c-1'&&row.kind==='exception'),eventId:'e-null-trace',traceId:null};
  const knownRequest=fixture.find(row=>row.kind==='request'&&row.attempt==='c-1');
  assert.equal(analyzeReleaseCorrelation([knownRequest,missingTrace]).associations[0].association,'trace_unknown');
  const unrelated={...fixture[3],project:'other-project'};
  assert.deepEqual(analyzeReleaseCorrelation([unrelated]).associations,[]);
  assert.throws(()=>analyzeReleaseCorrelation([{...fixture[2],attempt:'bad id'}]),/invalid request/u);
  assert.throws(()=>analyzeReleaseCorrelation([{...fixture[2],attempt:undefined}]),/invalid request/u);
  assert.throws(()=>analyzeReleaseCorrelation([{...fixture[2],revision:undefined}]),/invalid revision/u);
  assert.throws(()=>analyzeReleaseCorrelation([{...fixture[2],attemptEndAt:fixture[2].at}]),/attempt bounds/u);
  assert.throws(()=>analyzeReleaseCorrelation([fixture[3],fixture[3]]),/duplicate exception/u);
  assert.throws(()=>analyzeReleaseCorrelation(fixture,{start:10,end:10}),/window/u);
});

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {diagnoseSyntheticAlertEvidence} from './gcp-alert-evidence-triage.mjs';

const evidence=(overrides={})=>({
  signal:{status:'present'},
  policy:{status:'enabled',evaluation:'breached'},
  incident:{status:'open'},
  notification:{channel:'configured',delivery:'delivered'},
  ...overrides,
});

test('stops at missing signal and names scope/visibility checks first',()=>{
  const result=diagnoseSyntheticAlertEvidence(evidence({signal:{status:'missing'}}));
  assert.equal(result.diagnosis,'signal_missing');
  assert.match(result.next,/scope/);
  assert.equal(result.stages.delivery,'delivered');
});

test('separates no-data evaluation from a measured clear condition',()=>{
  assert.equal(diagnoseSyntheticAlertEvidence(evidence({policy:{status:'enabled',evaluation:'no_data'}})).diagnosis,'evaluation_has_no_data');
  assert.equal(diagnoseSyntheticAlertEvidence(evidence({policy:{status:'enabled',evaluation:'clear'},incident:{status:'not_found'}})).diagnosis,'no_breach_observed');
});

test('follows a breach without an incident to policy/incident evidence',()=>{
  assert.equal(diagnoseSyntheticAlertEvidence(evidence({incident:{status:'not_found'}})).diagnosis,'breach_without_open_incident');
});

test('separates channel configuration, failed delivery and delivered evidence',()=>{
  assert.equal(diagnoseSyntheticAlertEvidence(evidence({notification:{channel:'unconfigured',delivery:'not_attempted'}})).diagnosis,'channel_unconfigured');
  assert.equal(diagnoseSyntheticAlertEvidence(evidence({notification:{channel:'configured',delivery:'failed'}})).diagnosis,'delivery_failed');
  assert.equal(diagnoseSyntheticAlertEvidence(evidence()).diagnosis,'delivery_observed');
});

test('keeps unknown evidence explicit and rejects invalid states',()=>{
  assert.equal(diagnoseSyntheticAlertEvidence(evidence({signal:{status:'unknown'}})).diagnosis,'signal_unverified');
  assert.equal(diagnoseSyntheticAlertEvidence(evidence({policy:{status:'enabled',evaluation:'unknown'}})).diagnosis,'evaluation_unverified');
  assert.equal(diagnoseSyntheticAlertEvidence(evidence({notification:{channel:'configured',delivery:'unknown'}})).diagnosis,'delivery_unverified');
  assert.throws(()=>diagnoseSyntheticAlertEvidence(evidence({signal:{status:'healthy'}})),TypeError);
});

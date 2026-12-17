import assert from 'node:assert/strict';
import {test} from 'node:test';
import {evaluateSyntheticAlert} from './gcp-alert-lifecycle.mjs';

const threshold=.01;

test('missing data remains unknown instead of becoming a healthy zero',()=>{
  assert.deepEqual(evaluateSyntheticAlert({errorFraction:null,threshold,channelOutcome:'failed'}),
    {evaluation:'unknown',incident:'not_evaluated',notification:'not_attempted'});
});

test('a clear evaluated signal does not open an incident or exercise a channel',()=>{
  assert.deepEqual(evaluateSyntheticAlert({errorFraction:0,threshold,channelOutcome:'failed'}),
    {evaluation:'clear',incident:'not_created',notification:'not_attempted'});
});

test('an incident can open while notification delivery fails',()=>{
  assert.deepEqual(evaluateSyntheticAlert({errorFraction:.04,threshold,channelOutcome:'failed'}),
    {evaluation:'breached',incident:'created',notification:'failed'});
});

test('policy evaluation, incident creation and notification delivery can all be evidenced separately',()=>{
  assert.deepEqual(evaluateSyntheticAlert({errorFraction:.04,threshold,channelOutcome:'delivered'}),
    {evaluation:'breached',incident:'created',notification:'delivered'});
});

test('invalid ratios, thresholds and delivery outcomes fail closed',()=>{
  for(const errorFraction of [-.01,1.01,Infinity,NaN])
    assert.throws(()=>evaluateSyntheticAlert({errorFraction,threshold,channelOutcome:'delivered'}),RangeError);
  for(const value of [-.01,1.01,NaN])
    assert.throws(()=>evaluateSyntheticAlert({errorFraction:.2,threshold:value,channelOutcome:'delivered'}),RangeError);
  assert.throws(()=>evaluateSyntheticAlert({errorFraction:.2,threshold,channelOutcome:'unknown'}),TypeError);
});

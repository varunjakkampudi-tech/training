import assert from 'node:assert/strict';
import {test} from 'node:test';
import {summarizeSyntheticProfile} from './gcp-profiler-triage.mjs';

const scope = {service:'synthetic-checkout',revision:'candidate',profileType:'wall_time'};
const records = [
  { ...scope, stack:['request','route','parsePayload'], sampleMs:60 },
  { ...scope, stack:['request','route','cacheLookup'], sampleMs:30 },
  { ...scope, stack:['request','render'], sampleMs:10 },
  { ...scope, revision:'stable', stack:['request','fastPath'], sampleMs:500 },
  { ...scope, profileType:'heap', stack:['request','largeObject'], sampleMs:900 },
];

test('keeps profile selection scoped and distinguishes self from cumulative weight', () => {
  const result = summarizeSyntheticProfile(records, scope);
  assert.equal(result.totalSampleMs,100);
  assert.deepEqual(result.frames.find(frame => frame.name === 'route'), {
    name:'route',selfMs:0,totalMs:90,selfPercent:0,totalPercent:90,
  });
  assert.deepEqual(result.frames.find(frame => frame.name === 'parsePayload'), {
    name:'parsePayload',selfMs:60,totalMs:60,selfPercent:60,totalPercent:60,
  });
  assert.equal(result.frames.reduce((sum, frame) => sum + frame.selfPercent, 0),100);
  assert.ok(result.frames.reduce((sum, frame) => sum + frame.totalPercent, 0) > 100,
    'cumulative frame widths overlap and must not be summed as independent work');
});

test('returns no samples for an unmatched selection without interpreting that as zero work', () => {
  const result = summarizeSyntheticProfile(records, {...scope,revision:'missing-revision'});
  assert.deepEqual(result,{totalSampleMs:0,frames:[]});
});

test('rejects incomplete selection and malformed selected samples', () => {
  assert.throws(() => summarizeSyntheticProfile(records,{...scope,profileType:''}),TypeError);
  assert.throws(() => summarizeSyntheticProfile([{...scope,stack:[],sampleMs:2}],scope),TypeError);
  assert.throws(() => summarizeSyntheticProfile([{...scope,stack:['handler'],sampleMs:0}],scope),TypeError);
});

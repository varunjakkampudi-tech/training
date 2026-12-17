import assert from 'node:assert/strict';
import {test} from 'node:test';
import {assessSyntheticScrapeHealth,countSyntheticLabelValues} from './gcp-prometheus-scrape-triage.mjs';

const now=Date.parse('2026-02-03T10:10:00.000Z');
const context={expectedTargets:['checkout-a','checkout-b','inventory','billing'],now,maxAgeMs:60_000};
const sample=(target,secondsAgo,up)=>({target,at:now-secondsAgo*1000,up});

test('distinguishes healthy, scrape failure, stale and missing target evidence',()=>{
  assert.deepEqual(assessSyntheticScrapeHealth([
    sample('checkout-a',10,1),sample('checkout-a',30,0),sample('checkout-b',5,0),
    sample('inventory',120,1),sample('unknown-target',1,1),
  ],context),[
    {target:'checkout-a',state:'healthy',latestAt:new Date(now-10_000).toISOString(),ageMs:10_000},
    {target:'checkout-b',state:'scrape_failed',latestAt:new Date(now-5_000).toISOString(),ageMs:5_000},
    {target:'inventory',state:'stale',latestAt:new Date(now-120_000).toISOString(),ageMs:120_000},
    {target:'billing',state:'missing',latestAt:null},
  ]);
});

test('ignores future samples and reports distinct label values without inventing a safe threshold',()=>{
  assert.equal(assessSyntheticScrapeHealth([sample('checkout-a',-5,1)],context)[0].state,'missing');
  assert.deepEqual(countSyntheticLabelValues([
    {labels:{route:'/checkout',request_id:'r-1'}},
    {labels:{route:'/checkout',request_id:'r-2'}},
    {labels:{route:'/inventory'}},
  ],'request_id'),{labelName:'request_id',series:3,distinctValues:2,missingValues:1});
});

test('rejects invalid selections, timestamps, values and input bounds',()=>{
  assert.throws(()=>assessSyntheticScrapeHealth([], {...context,expectedTargets:['checkout-a','checkout-a']}),TypeError);
  assert.throws(()=>assessSyntheticScrapeHealth([sample('checkout-a',2,2)],context),TypeError);
  assert.throws(()=>assessSyntheticScrapeHealth([{target:'checkout-a',at:Number.NaN,up:1}],context),TypeError);
  assert.throws(()=>assessSyntheticScrapeHealth([{target:'checkout-a',at:Number.MAX_SAFE_INTEGER,up:1}],context),TypeError);
  assert.throws(()=>countSyntheticLabelValues([],''),TypeError);
  assert.throws(()=>assessSyntheticScrapeHealth(Array(20_001).fill(sample('checkout-a',1,1)),context),RangeError);
});

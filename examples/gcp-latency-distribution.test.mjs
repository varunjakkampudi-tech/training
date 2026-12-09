import assert from 'node:assert/strict';
import {test} from 'node:test';
import {goodBelow,histogram,mergeAligned,nearestRankBucket} from './gcp-latency-distribution.mjs';

const scope={metric:'synthetic-request-latency',unit:'ms',project:'training',service:'checkout',
  region:'training-region',start:'2026-01-01T00:00:00Z',end:'2026-01-01T00:05:00Z',population:'completed-requests'};
const bounds=[50,100,200,500,1000];
const cohort=(revision,samples)=>({scope:{...scope},revision,distribution:histogram(samples,bounds)});
const fast=n=>Array(n).fill(80);
const slow=n=>Array(n).fill(800);

test('global p95 can hide a small but degraded candidate, and threshold SLI still sees all',()=>{
  const stable=cohort('stable',fast(96)),candidate=cohort('candidate',slow(4));
  assert.deepEqual(nearestRankBucket(stable.distribution),{rank:92,lowerMs:50,upperExclusiveMs:100});
  assert.deepEqual(nearestRankBucket(candidate.distribution),{rank:4,lowerMs:500,upperExclusiveMs:1000});
  const global=mergeAligned([stable,candidate]);
  assert.deepEqual(nearestRankBucket(global),{rank:95,lowerMs:50,upperExclusiveMs:100});
  assert.deepEqual(goodBelow(global,200),{good:96,total:100,fraction:0.96});
  const shifted=mergeAligned([cohort('stable',fast(90)),cohort('candidate',slow(10))]);
  assert.deepEqual(nearestRankBucket(shifted),{rank:95,lowerMs:500,upperExclusiveMs:1000});
  assert.deepEqual(goodBelow(shifted,200),{good:90,total:100,fraction:0.9});
});

test('exact exclusive thresholds, finite caps, empty counts, overflow and incompatible scope',()=>{
  const edge=histogram([0,49,50,199,200,1000],bounds);
  assert.deepEqual(edge.counts,[2,1,1,1,0,1]);
  assert.deepEqual(goodBelow(edge,200),{good:4,total:6,fraction:4/6});
  assert.deepEqual(nearestRankBucket(edge,1000),{rank:6,lowerMs:1000,upperExclusiveMs:null});
  assert.equal(nearestRankBucket(histogram([],bounds)),null);
  assert.deepEqual(goodBelow(histogram([],bounds),200),{good:0,total:0,fraction:null});
  assert.throws(()=>goodBelow(edge,205),RangeError);
  assert.throws(()=>histogram([Infinity],bounds),RangeError);
  assert.throws(()=>histogram([1],[100,100]),RangeError);
  assert.throws(()=>histogram(new Array(1),bounds),RangeError);
  const a=cohort('stable',[80]),b=cohort('candidate',[120]);
  for(const k of ['metric','region','project','service','population']) {
    assert.throws(()=>mergeAligned([a,{...b,scope:{...scope,[k]:'other'}}]),RangeError);
  }
  assert.throws(()=>mergeAligned([a,{...b,scope:{...scope,end:'2026-01-01T00:10:00Z'}}]),RangeError);
  assert.throws(()=>mergeAligned([a,{...b,distribution:histogram([120],[100,200])}]),RangeError);
  assert.throws(()=>mergeAligned([a,a]),RangeError);
  assert.throws(()=>mergeAligned([{...a,distribution:{bounds:[50],counts:[,0],count:0}}]),RangeError);
  assert.throws(()=>histogram([1],[,100]),RangeError);
});

test('bounded exhaustive raw-sort oracle checks interval membership and exact boundary counts',t=>{
  const values=[49,200,1000];
  let comparisons=0;
  function probe(sequence) {
    if(sequence.length<5) {
      for(const value of values) probe([...sequence,value]);
      return;
    }
    for(let split=0;split<=sequence.length;split++) {
      const merged=mergeAligned([cohort('a',sequence.slice(0,split)),cohort('b',sequence.slice(split))]);
      const sorted=[...sequence].sort((a,b)=>a-b);
      for(const rank of [100,500,950,1000]) {
        const rawRank=Math.ceil(rank*sorted.length/1000);
        const item=sorted[rawRank-1];
        assert.deepEqual(nearestRankBucket(merged,rank),{rank:rawRank,
          lowerMs:bounds.filter(lower=>lower<=item).at(-1)??0,
          upperExclusiveMs:bounds.find(upper=>upper>item)??null});
        assert.equal(goodBelow(merged,200).good,sequence.filter(value=>value<200).length);
        comparisons++;
      }
    }
  }
  probe([]);
  assert.equal(comparisons,5832);
  t.diagnostic(comparisons+' independent raw-sort and direct-count comparisons');
});

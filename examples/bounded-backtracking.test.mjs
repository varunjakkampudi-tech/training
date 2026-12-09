import assert from 'node:assert/strict';
import {test} from 'node:test';
import {exactDurationPlans} from './bounded-backtracking.mjs';

function brute(durations,target) {
  const keys=new Set();
  for(let mask=0;mask<2**durations.length;mask++) {
    const chosen=durations.filter((_,index)=>mask & 2**index);
    if(chosen.reduce((sum,n)=>sum+n,0)===target) {
      keys.add(JSON.stringify(chosen.sort((a,b)=>a-b)));
    }
  }
  return [...keys].sort();
}
const keys=plans=>plans.map(plan=>JSON.stringify(plan)).sort();

test('matches an independent subset oracle on all 17,745 short inputs and targets',t=>{
  let level=[[]];
  let count=0;
  for(let size=0;size<=5;size++){
    for(const durations of level){
      for(let target=0;target<=12;target++){
        assert.deepEqual(keys(exactDurationPlans(durations,target).plans),brute(durations,target));
        count++;
      }
    }
    level=level.flatMap(values=>[1,2,3,4].map(n=>[...values,n]));
  }
  assert.equal(count,17_745);
  t.diagnostic(count+' independent exact-plan decisions with bounded exhaustive search.');
});

test('distinguishes duplicate siblings from valid multiplicity, preserves input and handles zero',()=>{
  const input=Object.freeze([3,1,2,1]);
  assert.deepEqual(exactDurationPlans(input,2).plans,[[1,1],[2]]);
  assert.deepEqual(exactDurationPlans(input,3).plans,[[1,2],[3]]);
  assert.deepEqual(input,[3,1,2,1]);
  assert.deepEqual(exactDurationPlans(input,0),{plans:[[]],visited:1});
  assert.deepEqual(exactDurationPlans([9,10],8),{plans:[],visited:1});
  // Equal values do not generate every positional permutation.
  assert.deepEqual(exactDurationPlans(new Array(16).fill(1),8),
    {plans:[new Array(8).fill(1)],visited:9});
});

test('budget failures are explicit and no partial result is silently returned',()=>{
  assert.throws(()=>exactDurationPlans([1,2,3],3,{maxResults:1}),/Result budget/u);
  assert.throws(()=>exactDurationPlans([1,2,3],3,{maxStates:1}),/Search state budget/u);
  assert.throws(()=>exactDurationPlans(new Array(17).fill(1),3),RangeError);
  assert.throws(()=>exactDurationPlans([0,2],2),RangeError);
  assert.throws(()=>exactDurationPlans([1,-1],1),RangeError);
  assert.throws(()=>exactDurationPlans(new Array(2),1),RangeError);
});

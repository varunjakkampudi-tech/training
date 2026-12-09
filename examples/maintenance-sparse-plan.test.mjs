import assert from 'node:assert/strict';
import {test} from 'node:test';
import {bestSparsePlan} from './maintenance-sparse-plan.mjs';

const job=(units,score)=>({units,score});
const answer=(options,budget)=>{
  const {used,score,indices}=bestSparsePlan(options,budget);
  return {used,score,indices};
};
function oracle(options,budget) {
  const feasible=[];
  for(let mask=0;mask<2**options.length;mask++) {
    const selected=options.map((option,i)=>({option,i})).filter((_,i)=>mask&(1<<i));
    const used=selected.reduce((a,{option})=>a+option.units,0);
    if(used<=budget) feasible.push({used,score:selected.reduce((a,{option})=>a+option.score,0),
      indices:selected.map(({i})=>i)});
  }
  return feasible.sort((a,b)=>{
    const rank=b.score-a.score||a.indices.length-b.indices.length;
    if(rank) return rank;
    const index=a.indices.findIndex((value,i)=>value!==b.indices[i]);
    return index===-1?0:a.indices[index]-b.indices[index];
  })[0];
}

test('choose a witness under a huge budget without capacity-indexed memory',()=>{
  const jobs=[job(50_000_000_000,6),job(49_000_000_000,7),job(100_000_000_000,12),job(1,0)];
  const result=bestSparsePlan(jobs,100_000_000_000);
  assert.deepEqual({used:result.used,score:result.score,indices:result.indices},
    {used:99_000_000_000,score:13,indices:[0,1]});
  assert.equal(result.peakFrontier,3);
  assert.equal(result.peakCandidates,6);
  const max=Number.MAX_SAFE_INTEGER;
  assert.deepEqual(answer([job(max-5,9),job(6,3),job(5,2)],max),
    {used:max,score:11,indices:[0,2]});
});

test('retain higher-cost earlier witnesses when a cheaper choice does not dominate',()=>{
  assert.deepEqual(answer([job(8,5),job(3,5)],8),{used:8,score:5,indices:[0]});
  assert.deepEqual(answer([job(8,5),job(3,5),job(4,2)],8),{used:7,score:7,indices:[1,2]});
  assert.deepEqual(answer([job(1,3),job(1,3),job(2,6)],2),{used:2,score:6,indices:[2]});
  assert.deepEqual(answer([job(1,0),job(1,0)],2),{used:0,score:0,indices:[]});
});

test('bounded exhaustive node witnesses match independent positional subset ranking',t=>{
  const alphabet=[job(1,1),job(2,3),job(5,3)];
  let cases=0;
  function walk(options) {
    for(let budget=0;budget<=8;budget++) {
      assert.deepEqual(answer(options,budget),oracle(options,budget),JSON.stringify({options,budget}));
      cases++;
    }
    if(options.length<5) for(const value of alphabet) walk([...options,value]);
  }
  walk([]);
  assert.equal(cases,3276);
  t.diagnostic(cases+' independently ranked positional subset witnesses');
});

test('reject an excessive frontier and invalid caps rather than approximating',()=>{
  const jobs=[job(1,1),job(2,3),job(4,9)];
  assert.throws(()=>bestSparsePlan(jobs,7,{frontierLimit:3}),/no exact result/);
  assert.deepEqual(bestSparsePlan(jobs,7,{frontierLimit:8}),
    {used:7,score:13,indices:[0,1,2],peakFrontier:8,peakCandidates:8});
  assert.throws(()=>bestSparsePlan(jobs,Number.MAX_SAFE_INTEGER+1),RangeError);
  assert.throws(()=>bestSparsePlan([job(0,1)],2),RangeError);
  assert.throws(()=>bestSparsePlan(jobs,7,{frontierLimit:4097}),RangeError);
});

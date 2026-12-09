import assert from 'node:assert/strict';
import {test} from 'node:test';
import {bestMaintenancePlan} from './maintenance-plan.mjs';

const job=(units,score)=>({units,score});
function subsetOracle(options,budget) {
  let best={score:0,used:0,indices:[]};
  for(let mask=1;mask<2**options.length;mask++) {
    const indices=[];
    let used=0,score=0;
    for(const [index,option] of options.entries()) {
      if (!(mask & (1<<index))) continue;
      indices.push(index);
      used+=option.units;
      score+=option.score;
    }
    if(used>budget) continue;
    const firstDifferent=indices.findIndex((index,j)=>best.indices[j]!==index);
    const wins=score>best.score || (score===best.score &&
      (indices.length<best.indices.length || (indices.length===best.indices.length &&
        firstDifferent!==-1 && indices[firstDifferent]<best.indices[firstDifferent])));
    if(wins) best={score,used,indices};
  }
  return best;
}
const choose=(options,budget)=>{
  const {score,used,indices}=bestMaintenancePlan(options,budget);
  return {score,used,indices};
};

test('choose a concrete feasible plan, not just a maximum value',()=>{
  assert.deepEqual(choose([job(10,60),job(20,100),job(30,120)],50),
    {score:220,used:50,indices:[1,2]});
  assert.deepEqual(choose([job(1,0)],1),{score:0,used:0,indices:[]});
});

test('equal score prefers fewer jobs, then lexicographically earlier input indices',()=>{
  assert.deepEqual(choose([job(1,3),job(1,3),job(2,6)],2),{score:6,used:2,indices:[2]});
  assert.deepEqual(choose([job(2,6),job(1,3),job(1,3)],2),{score:6,used:2,indices:[0]});
  assert.deepEqual(choose([job(3,5),job(2,5),job(2,5)],3),{score:5,used:3,indices:[0]});
  assert.deepEqual(choose([job(2,5),job(2,5),job(2,5)],4),{score:10,used:4,indices:[0,1]});
});

test('independent subset witnesses on bounded ordered sequences',t=>{
  const alphabet=[job(1,0),job(1,1),job(2,1),job(2,3),job(3,3)];
  let cases=0;
  function walk(options) {
    for(let budget=0;budget<=7;budget++) {
      assert.deepEqual(choose(options,budget),subsetOracle(options,budget),JSON.stringify({options,budget}));
      cases++;
    }
    if(options.length<4) for(const value of alphabet) walk([...options,value]);
  }
  walk([]);
  assert.equal(cases,6248);
  t.diagnostic(cases+' independent witness comparisons, including ties');
});

test('caps and empty plan are explicit and input is not mutated',()=>{
  const frozen=Object.freeze(Array.from({length:64},()=>Object.freeze(job(1,1_000_000))));
  const plan=bestMaintenancePlan(frozen,4096);
  assert.deepEqual(plan,{score:64_000_000,used:64,indices:[...frozen.keys()],
    tableCellsPerField:266305,computedStates:262208});
  assert.deepEqual(bestMaintenancePlan([],0),{score:0,used:0,indices:[],
    tableCellsPerField:1,computedStates:0});
  assert.throws(()=>bestMaintenancePlan([job(0,2)],4),RangeError);
  assert.throws(()=>bestMaintenancePlan([],4097),RangeError);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { meetMaintenancePlan } from './maintenance-plan-meet.mjs';
import { bestMaintenancePlan } from './maintenance-plan.mjs';
import { bestSparsePlan } from './maintenance-sparse-plan.mjs';
const result = ({units, score, indices}) => ({units, score, indices});

function oracle(jobs, budget) {
  const eligible = [];
  for (let mask = 0; mask < 2 ** jobs.length; mask++) {
    const indices = jobs.map((_, i) => i).filter(i => mask & (1 << i));
    const sum = property => indices.reduce((n, i) => n + jobs[i][property], 0);
    const units = sum('units');
    if (units <= budget) eligible.push({units, score: sum('score'), indices});
  }
  eligible.sort((a,b) => b.score - a.score || a.indices.length - b.indices.length
    || a.indices.join('').localeCompare(b.indices.join(''), 'en'));
  return eligible[0];
}
test('648 independent subset oracle comparisons, with zero cost and duplicate jobs', () => {
  const types = [{units: 0, score: 2}, {units: 2, score: 2}, {units: 3, score: 0}];
  for (let encoded = 0; encoded < 81; encoded++) {
    const jobs = Array.from({length:4}, (_, i) => types[Math.floor(encoded / 3 ** i) % 3]);
    for (let budget = 0; budget < 8; budget++) {
      assert.deepEqual(result(meetMaintenancePlan(jobs, budget)), oracle(jobs, budget));
    }
  }
});
test('ties choose fewest, then earliest position; unused capacity is not a tie-breaker', () => {
  assert.deepEqual(result(meetMaintenancePlan([{units: 4, score: 2}, {units: 2, score: 2}], 4)),
    {units: 4, score: 2, indices: [0]});
  assert.deepEqual(result(meetMaintenancePlan([{units: 4, score: 2}, {units: 2, score: 1}, {units: 2, score: 1}], 4)),
    {units: 4, score: 2, indices: [0]});
});
test('18 distinct jobs and a huge numeric budget have bounded half states', () => {
  const target = 100_000;
  const jobs = Array.from({length:18}, (_, i) => ({units: 2 ** i * 1_000_000, score: 2 ** i}));
  const budget = target * 1_000_000;
  const proof = meetMaintenancePlan(jobs, budget);
  assert.deepEqual(proof, {units:budget, score:target,
    indices: jobs.map((_,i)=>i).filter(i => target & (1 << i)), leftStates:512, rightStates:196});
  assert.throws(() => bestMaintenancePlan(jobs, budget), RangeError);
  assert.throws(() => bestSparsePlan(jobs, budget, {frontierLimit:128}), /frontier limit/);
});
test('rejects oversized workloads, sparse inputs and unsafe numeric totals', () => {
  assert.throws(() => meetMaintenancePlan(Array(21).fill({units:1, score:1}), 1), RangeError);
  assert.throws(() => meetMaintenancePlan(Array(1), 1), RangeError);
  assert.throws(() => meetMaintenancePlan([{units:0, score:Number.MAX_SAFE_INTEGER},{units:0,score:1}], 0), RangeError);
});

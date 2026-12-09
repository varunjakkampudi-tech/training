import assert from 'node:assert/strict';
import {test} from 'node:test';
import {bestMaintenanceScore} from './maintenance-budget.mjs';

const item = (units, score) => ({units, score});

function subsetOracle(options, budget) {
  let optimum = 0;
  for (let mask = 0; mask < 2 ** options.length; mask++) {
    let units = 0;
    let score = 0;
    for (let i = 0; i < options.length; i++) {
      if (mask & (1 << i)) {
        units += options[i].units;
        score += options[i].score;
      }
    }
    if (units <= budget) optimum = Math.max(optimum, score);
  }
  return optimum;
}

test('a density-greedy plan scores 160, but the legal optimum scores 220', () => {
  const options = [item(10,60), item(20,100), item(30,120)];
  assert.equal(options[0].score + options[1].score,160);
  assert.deepEqual(bestMaintenanceScore(options,50), {score:220,capacityCells:51,updates:93});
});

test('one option is not reused and equal-valued distinct options may both count', () => {
  assert.equal(bestMaintenanceScore([item(2,5)],4).score,5);
  assert.equal(bestMaintenanceScore([item(2,5),item(2,5)],4).score,10);
  assert.deepEqual(bestMaintenanceScore([item(1,10)],0), {score:0,capacityCells:1,updates:0});
});

test('bounded exhaustive oracle across ordered options, budgets and duplicate scores', (t) => {
  const candidates = [item(1,0), item(2,1), item(2,3), item(3,2)];
  let checked = 0;
  function walk(options, depth) {
    for (let budget = 0; budget <= 7; budget++) {
      assert.equal(bestMaintenanceScore(options,budget).score,
        subsetOracle(options,budget),JSON.stringify({options,budget}));
      checked++;
    }
    if (depth < 4) for (const candidate of candidates) walk([...options,candidate],depth+1);
  }
  walk([],0);
  assert.equal(checked,2728);
  t.diagnostic(checked + ' independent positional subset comparisons');
});

test('explicit maximum memory and work counts, without timing claims', () => {
  const options = Array.from({length:64},() => item(1,1_000_000));
  assert.deepEqual(bestMaintenanceScore(options,4096),
    {score:64_000_000,capacityCells:4097,updates:262144});
});

test('reject invalid and oversized inputs before allocation', () => {
  for (const [options,budget] of [
    [null,2], [[],1.5], [[],4097], [[],Infinity],
    [Array(65).fill(item(1,1)),1], [[item(0,100)],10], [[item(3,-1)],10],
    [[item(4097,1)],10], [[item(1,1_000_001)],10], [Array(1),1],
  ]) assert.throws(() => bestMaintenanceScore(options,budget),RangeError);
});

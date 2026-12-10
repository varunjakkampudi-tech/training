import assert from 'node:assert/strict';
import test from 'node:test';
import {declaredCases, runDeclaredCases} from './maintenance-plan-budget-choice.mjs';

function exhaustive(options, budget) {
  let best;
  for (let mask = 0; mask < 2 ** options.length; mask++) {
    const indices = options.flatMap((_, i) => mask & (2 ** i) ? [i] : []);
    const totals = indices.reduce((result, i) => ({
      score: result.score + options[i].score,
      used: result.used + options[i].units
    }), {score: 0, used: 0});
    if (totals.used > budget) continue;
    const contender = {...totals, indices};
    if (!best || compare(contender, best) < 0) best = contender;
  }
  return best;
}

function compare(a, b) {
  if (a.score !== b.score) return b.score - a.score;
  if (a.indices.length !== b.indices.length) return a.indices.length - b.indices.length;
  const first = a.indices.findIndex((value, index) => value !== b.indices[index]);
  return first < 0 ? 0 : a.indices[first] - b.indices[first];
}

const witness = ({score, used, indices}) => ({score, used, indices});

test('every completing solver returns the exhaustive optimum and full witness', () => {
  for (const [i, {name, budget, dense, sparse, limitedSparse}] of runDeclaredCases().entries()) {
    const expected = exhaustive(declaredCases()[i].options, budget);
    for (const result of [dense, sparse, limitedSparse].filter(Boolean)) {
      assert.deepEqual(witness(result), expected, name);
    }
  }
});

test('overlapping costs stay narrow even when the dense table visits most cells', () => {
  const [{dense, sparse, limitedSparse}] = runDeclaredCases();
  assert.equal(dense.computedStates, 49_164);
  assert.equal(dense.tableCellsPerField * 5, 266_305);
  assert.equal(sparse.peakCandidates, 13);
  assert.equal(sparse.peakFrontier, 13);
  assert.deepEqual(limitedSparse, sparse);
});

test('distinct improving costs fill every dense budget column and defeat the sparse cap', () => {
  const [, {dense, sparse, limitedSparse}] = runDeclaredCases();
  assert.equal(dense.computedStates, 4_608);
  assert.equal(dense.tableCellsPerField * 5, 25_600);
  assert.equal(sparse.peakCandidates, 512);
  assert.equal(sparse.peakFrontier, 512);
  assert.equal(limitedSparse, null);
});

test('a huge numeric budget does not authorize any dense allocation', () => {
  const [, , {dense, sparse, limitedSparse}] = runDeclaredCases();
  assert.equal(dense, null);
  assert.equal(sparse.peakCandidates, 6);
  assert.equal(sparse.peakFrontier, 6);
  assert.deepEqual(limitedSparse, sparse);
});

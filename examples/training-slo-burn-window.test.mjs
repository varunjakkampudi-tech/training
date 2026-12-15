import assert from 'node:assert/strict';
import test from 'node:test';

function state(minutes) {
  function above(window, threshold) {
    const rows = minutes.slice(-window);
    if (rows.length < window || rows.some(row => row === null)) return null;
    const sums = rows.reduce(([bad, total], row) => [bad + row[0], total + row[1]], [0, 0]);
    return sums[1] === 0 ? null : sums[0] * 10000 > threshold * sums[1];
  }
  const pair = (long, short, threshold) => {
    const a = above(long, threshold);
    const b = above(short, threshold);
    return a === false || b === false ? false : a === true && b === true ? true : null;
  };
  const fast = pair(60, 5, 144);
  const slow = pair(360, 30, 60);
  return fast === true || slow === true ? 'page' : fast === false && slow === false ? 'quiet' : 'unknown';
}
const rows = (n, bad, total = 1000) => Array.from({length:n}, () => [bad, total]);
test('ongoing fast burn pages; a recovered burst stops paging', () => {
  assert.equal(state([...rows(300,0), ...rows(60,20)]), 'page');
  assert.equal(state([...rows(300,0), ...rows(55,20), ...rows(5,0)]), 'quiet');
});
test('persistent slower burn pages without crossing the fast threshold', () => {
  assert.equal(state(rows(360,8)), 'page');
});
test('zero traffic and missing data are not evidence of health', () => {
  assert.equal(state(rows(360,0,0)), 'unknown');
  assert.equal(state([...rows(359,20), null]), 'unknown');
});
test('volume-weight the observations; do not average percentages', () => {
  assert.equal(state(Array.from({length:180}, () => [[1,1],[0,1000]]).flat()), 'quiet');
});

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {boundedEditDistance} from './bounded-edit-distance.mjs';

function oracle(a,b) {
  const x = [...a.normalize('NFC')];
  const y = [...b.normalize('NFC')];
  const table = Array.from({length:x.length+1}, () => new Array(y.length+1));
  for (let i = 0; i <= x.length; i++) table[i][0] = i;
  for (let j = 0; j <= y.length; j++) table[0][j] = j;
  for (let i = 1; i <= x.length; i++) {
    for (let j = 1; j <= y.length; j++) {
      table[i][j] = x[i-1] === y[j-1] ? table[i-1][j-1] :
        Math.min(table[i-1][j-1],table[i-1][j],table[i][j-1]) + 1;
    }
  }
  return table[x.length][y.length];
}

test('matches full-matrix oracle across 16,129 ordered pairs and seven limits',t => {
  const strings = [''];
  let level = [''];
  for (let i = 0; i < 6; i++) {
    level = level.flatMap(word => [word + 'a',word + 'b']);
    strings.push(...level);
  }
  assert.equal(strings.length ** 2,16_129);
  let cases = 0;
  for (const a of strings) {
    for (const b of strings) {
      const exact = oracle(a,b);
      for (let k = 0; k <= 6; k++) {
        assert.equal(boundedEditDistance(a,b,k).distance,exact <= k ? exact : null,
          JSON.stringify({a,b,k,exact}));
        cases++;
      }
    }
  }
  assert.equal(cases,112_903);
  t.diagnostic(cases + ' cutoff comparisons to an unbanded oracle.');
});

test('defines code point, normalization, cutoff and empty-input semantics',() => {
  const distance = (a,b,k) => boundedEditDistance(a,b,k).distance;
  assert.equal(distance('kitten','sitting',3),3);
  assert.equal(distance('kitten','sitting',2),null);
  assert.equal(distance('','',0),0);
  assert.equal(distance('abc','',3),3);
  assert.equal(distance('abc','',2),null);
  assert.equal(distance('e\u0301','é',0),0);
  assert.equal(distance('a🧪','a🧠',1),1);
  assert.equal(distance('ab','ba',1),null); // No special transpose operation.
  assert.equal(distance('é','e',1),1); // NFC does not strip accents.
  assert.equal(distance('a','b',Number.MAX_SAFE_INTEGER),1);
  for (const k of [-1,1.2,Infinity,NaN,'2']) assert.throws(() => distance('a','b',k),RangeError);
  assert.throws(() => distance(null,'b',0),TypeError);
});

test('proves a fixed-band work and row-width bound on 10,000 code points', t => {
  const left = 'a'.repeat(10_000);
  const right = 'a'.repeat(4_999) + 'b' + 'a'.repeat(4_999) + 'c';
  const stats = boundedEditDistance(left,right,2);
  assert.equal(stats.distance,2);
  assert.equal(stats.rowWidth,5);
  assert.equal(stats.visitedCells,49_999);
  assert.ok(stats.visitedCells <= 5 * (left.length + 1));
  const lengthReject = boundedEditDistance(left,right + 'aaa',2);
  assert.deepEqual(lengthReject,{distance:null,visitedCells:0,rowWidth:0});
  const early = boundedEditDistance(left,'b'.repeat(10_000),2);
  assert.equal(early.distance,null);
  assert.ok(early.visitedCells <= 20);
  t.diagnostic(stats.visitedCells + ' visited cells vs ' + (10_001 ** 2) +
    ' cells in the full matrix; two rolling rows of width ' + stats.rowWidth + '.');
});

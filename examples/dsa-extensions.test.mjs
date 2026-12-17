import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeSort, insert, dictionary, matches, suffixIndex, maxFlow, huffman} from './dsa-extensions.mjs';

test('merge preserves equal-key order and leaves input alone', () => {
  const a = ['2a','1b','2c','1d'];
  assert.deepEqual(mergeSort(a,(x,y)=>x[0]-y[0]), ['1b','1d','2a','2c']);
  assert.equal(a[0], '2a');
  assert.deepEqual(mergeSort([]), []);
});

test('AVL invariants after every insert, including double rotations and ties', () => {
  function check(node, low, high) {
    if (!node) return 0;
    assert.ok(low < node.key && node.key < high);
    const a = check(node.left, low, node.key), b = check(node.right, node.key, high);
    assert.ok(Math.abs(a-b) <= 1);
    assert.equal(node.height, Math.max(a,b)+1);
    return node.height;
  }
  for (const input of [[30,10,20],[10,30,20],[30,20,10],[10,20,30],
      Array.from({length:200},(_,i)=>i*73%137)]) {
    let root;
    for (const key of input) {
      root = insert(root,key);
      check(root,-Infinity,Infinity);
    }
    const keys = node => node ? [...keys(node.left),node.key,...keys(node.right)] : [];
    assert.deepEqual(keys(root), [...new Set(input)].sort((a,b)=>a-b));
  }
});

test('prefix is distinct from a complete word', () => {
  const lookup = dictionary(['car','cart','cat']);
  assert.deepEqual(['ca','car','cart','cab'].map(lookup), ['prefix','word','word','absent']);
});

test('KMP agrees with direct scan, including overlapping matches', () => {
  for (let i=1;i<256;i++) {
    const text=i.toString(2).slice(1);
    for (let j=2;j<32;j++) {
      const p=j.toString(2).slice(1);
      assert.deepEqual(matches(text,p), Array.from(text,(_,k)=>k).filter(k=>text.startsWith(p,k)));
    }
  }
  assert.deepEqual(matches('ababa','aba'),[0,2]);
  assert.throws(()=>matches('',''),RangeError);
});

test('suffix order and last column', () => {
  assert.deepEqual(suffixIndex('banana'), {order:[6,5,3,1,0,4,2],bwt:'annb$aa'});
  assert.deepEqual(suffixIndex(''), {order:[0],bwt:'$'});
  assert.throws(()=>suffixIndex('$'),RangeError);
});

test('reverse residual edge reroutes first assignment', () => {
  const m=Array.from({length:6},()=>Array(6).fill(0));
  for (const [a,b] of [[0,1],[0,2],[1,3],[1,4],[2,3],[3,5],[4,5]]) m[a][b]=1;
  assert.equal(maxFlow(m),2);
  assert.equal(maxFlow([[0,0],[0,0]]),0);
  assert.throws(()=>maxFlow([[0]]),RangeError);
});

test('prefix-free Huffman code achieves known weighted cost', () => {
  const text='aaaaabbc', codes=huffman(text);
  for (const a of codes.values()) for (const b of codes.values())
    if (a!==b) assert.ok(!a.startsWith(b));
  assert.equal(new Set(codes.values()).size,3);
  assert.equal([...text].map(ch=>codes.get(ch)).join('').length,11);
  assert.equal(huffman('aaa').get('a'),'0');
  assert.equal(huffman('').size,0);
});

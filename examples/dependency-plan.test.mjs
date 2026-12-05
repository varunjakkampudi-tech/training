import assert from 'node:assert/strict';
import {test} from 'node:test';
import {planWork} from './dependency-plan.mjs';

test('handles empty input', () => assert.deepEqual(planWork([]), {ok:true, order:[]}));

test('handles a release DAG and coalesces duplicate declarations without mutating inputs', () => {
  const work = Object.freeze([
    {id:'deploy', after:Object.freeze(['test','image','test'])},
    {id:'test', after:Object.freeze(['compile'])},
    {id:'image', after:Object.freeze(['compile'])},
    {id:'compile', after:Object.freeze([])}
  ].map(Object.freeze));
  assert.deepEqual(planWork(work), {ok:true, order:['compile','test','image','deploy']});
  assert.equal(work[0].after.length, 3);
});

test('fails closed on malformed, absent, or duplicate references', () => {
  for (const input of [null, [{}], [{id:'x',after:['missing']}], [{id:'x',after:[]},{id:'x',after:[]}],
    [{id:' x',after:[]}], [{id:'x',after:Array(1)}]]) assert.throws(() => planWork(input), TypeError);
});

test('reports both cycle members and downstream nodes, without a partial execution order', () => {
  const work = [{id:'a',after:['b']},{id:'b',after:['a']},{id:'c',after:['b']},
    {id:'ready',after:[]},{id:'self',after:['self']}];
  assert.deepEqual(planWork(work), {ok:false,blocked:['a','b','c','self']});
});

test('matches a brute-force order-existence oracle for all 512 three-node digraphs', () => {
  const ids = ['a','b','c'];
  const orders = ['abc','acb','bac','bca','cab','cba'];
  function isValid(order, items) {
    return order.length === ids.length && new Set(order).size === ids.length &&
      items.every(({id,after}) => order.includes(id) && after.every(prev => order.indexOf(prev) < order.indexOf(id)));
  }
  for (let mask=0; mask<512; mask++) {
    const items = ids.map((id,i) => ({id,after:ids.filter((_,j) => (mask & (1 << (3*i+j))) !== 0)}));
    const actual = planWork(items);
    assert.equal(actual.ok,orders.some(order => isValid([...order],items)), 'fixture '+mask);
    if (actual.ok) assert.ok(isValid(actual.order,items), 'fixture '+mask);
  }
});

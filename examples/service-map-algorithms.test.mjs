import assert from 'node:assert/strict';
import {test} from 'node:test';
import {treeOrders,shortestHopPath,depthFirstReach,StableMinHeap} from './service-map-algorithms.mjs';

function shapes(size) {
  if (size === 0) return [null];
  return Array.from({length:size},(_,left) =>
    shapes(left).flatMap(a=>shapes(size-left-1).map(b=>[a,b]))).flat();
}

function label(shape) {
  let id = 0;
  const convert = form => form === null ? null :
    {value:++id,left:convert(form[0]),right:convert(form[1])};
  return convert(shape);
}

function recursive(node) {
  if (!node) return {preorder:[],inorder:[],postorder:[]};
  const l=recursive(node.left), r=recursive(node.right);
  return {
    preorder:[node.value,...l.preorder,...r.preorder],
    inorder:[...l.inorder,node.value,...r.inorder],
    postorder:[...l.postorder,...r.postorder,node.value],
  };
}

test('tree traversals match a recursive reference for 65 shapes and a 6000-node chain',() => {
  let total=0;
  for(let size=0;size<=5;size++) for (const shape of shapes(size)) {
    const tree=label(shape);
    assert.deepEqual(treeOrders(tree),recursive(tree));
    total++;
  }
  assert.equal(total,65);
  let root=null;
  for(let i=0;i<6000;i++) root={value:i,left:root,right:null};
  const order=treeOrders(root);
  assert.equal(order.preorder.length,6000);
  assert.deepEqual(order.inorder,Array.from({length:6000},(_,i)=>i));
  const self={value:'loop',left:null,right:null};
  self.left=self;
  assert.throws(()=>treeOrders(self),TypeError);
  assert.throws(()=>treeOrders({value:'missing child',left:null}),TypeError);
  const leaf={value:'leaf',left:null,right:null};
  assert.throws(()=>treeOrders({value:'root',left:leaf,right:leaf}),TypeError);
});

test('BFS route and DFS reach match all-pairs matrix for every four-node directed graph',t => {
  const names=['a','b','c','d'];
  const edges=names.flatMap((a,i)=>names.flatMap((b,j)=>a===b ? [] : [[i,j]]));
  let compared=0;
  for(let graphId=0;graphId<2**edges.length;graphId++) {
    const graph=new Map(names.map(vertex=>[vertex,[]]));
    const matrix=names.map((_,i)=>names.map((_,j)=>i===j ? 0 : Infinity));
    for(const [index,[i,j]] of edges.entries()) if (graphId & 2**index) {
      graph.get(names[i]).push(names[j]);
      matrix[i][j]=1;
    }
    for(let k=0;k<4;k++) for(let i=0;i<4;i++) for(let j=0;j<4;j++) {
      matrix[i][j]=Math.min(matrix[i][j],matrix[i][k]+matrix[k][j]);
    }
    for(let i=0;i<4;i++) {
      const seen=depthFirstReach(graph,names[i]);
      for(let j=0;j<4;j++) {
        const path=shortestHopPath(graph,names[i],names[j]);
        const exists=Number.isFinite(matrix[i][j]);
        assert.equal(seen.has(names[j]),exists);
        if (exists) {
          assert.equal(path.length-1,matrix[i][j]);
          assert.equal(path[0],names[i]);
          assert.equal(path.at(-1),names[j]);
          for(let p=1;p<path.length;p++) assert.ok(graph.get(path[p-1]).includes(path[p]));
        } else assert.equal(path,null);
        compared++;
      }
    }
  }
  assert.equal(compared,65_536);
  // Four-vertex exhaustion alone cannot distinguish this DFS-like LIFO mutant from BFS.
  const five=new Map([
    ['start',['short','long']],['short',['end']],['long',['middle']],
    ['middle',['end']],['end',[]],
  ]);
  assert.deepEqual(shortestHopPath(five,'start','end'),['start','short','end']);
  assert.throws(()=>shortestHopPath(new Map([['a',['b']]]),'a','a'),TypeError);
  assert.throws(()=>depthFirstReach(new Map(),'a'),RangeError);
  assert.throws(()=>depthFirstReach(new Map([['a',new Array(1)]]),'a'),TypeError);
  t.diagnostic(compared+' source-target cases across 4,096 directed graphs.');
});

test('stable heap matches a sorted reference on 2187 mixed push/pop traces',() => {
  for(let trace=0;trace<3**7;trace++) {
    const model=[];
    const heap=new StableMinHeap();
    let remaining=trace;
    for(let step=0;step<7;step++) {
      const action=remaining%3;
      remaining=Math.floor(remaining/3);
      if(action===2) {
        model.sort((a,b)=>a.priority-b.priority || a.step-b.step);
        assert.equal(heap.pop(),model.shift()?.step);
      } else {
        model.push({priority:action,step});
        heap.push(action,step);
      }
      assert.equal(heap.size,model.length);
    }
    model.sort((a,b)=>a.priority-b.priority || a.step-b.step);
    assert.deepEqual(model.map(()=>heap.pop()),model.map(entry=>entry.step));
    assert.equal(heap.pop(),undefined);
  }
  assert.throws(()=>new StableMinHeap().push(NaN,'job'),TypeError);
});

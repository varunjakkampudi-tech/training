import assert from 'node:assert/strict';
import {test} from 'node:test';
import {setTimeout as delay} from 'node:timers/promises';
import {startAdmission} from './bounded-service-admission.mjs';

async function until(label,predicate) {
  const end=performance.now()+2500;
  while (performance.now()<end) {
    if (predicate()) return;
    await delay(15);
  }
  throw new Error('missing observation: '+label);
}

async function demo(waiting,phase) {
  const started=[];
  const finish=new Map();
  const requests=[];
  const lab=await startAdmission({workers:2,waiting,work:id=>{
    started.push(id);
    return new Promise(resolve=>finish.set(id,()=>resolve('completed')));
  }});
  function request(id,signal) {
    const budget=AbortSignal.timeout(4000);
    const bounded=signal ? AbortSignal.any([signal,budget]) : budget;
    const promise=fetch(lab.url+'/work/'+id,{signal:bounded}).then(async response=>({
      status:response.status,body:await response.json(),
    }));
    requests.push(promise);
    // Keep intentional link failures from becoming unhandled before assertions.
    promise.catch(()=>{});
    return promise;
  }
  try {
    await phase({lab,started,finish,request});
  } finally {
    const stopped=lab.close();
    for (const release of finish.values()) release();
    await stopped;
    await Promise.allSettled(requests);
  }
}

test('no waiting trades queue delay for immediate overload rejection',async()=>{
  await demo(0,async({lab,started,finish,request})=>{
    const a=request('a'),b=request('b');
    await until('both workers occupied',()=>lab.snapshot().active===2&&started.length===2);
    assert.deepEqual(await request('c'),{status:503,body:{code:'admission-full'}});
    assert.equal(lab.snapshot().peakWaiting,0);
    for (const release of finish.values()) release();
    assert.equal((await a).status,200);
    assert.equal((await b).status,200);
    assert.deepEqual(started.slice().sort(),['a','b']);
  });
});

test('bounded waiting preserves FIFO and a disconnected waiter frees capacity',async()=>{
  await demo(2,async({lab,started,finish,request})=>{
    const a=request('a'), b=request('b');
    await until('both workers occupied',()=>lab.snapshot().active===2&&started.length===2);
    const waiting=request('c');
    await until('c waiting',()=>lab.snapshot().waiting===1);
    const disconnect=new AbortController();
    const abandoned=request('d',disconnect.signal);
    await until('d waiting',()=>lab.snapshot().waiting===2);
    assert.deepEqual(await request('x'),{status:503,body:{code:'admission-full'}});
    disconnect.abort();
    await assert.rejects(abandoned,{name:'AbortError'});
    await until('abandoned capacity released',()=>lab.snapshot().waiting===1);
    const admitted=request('e');
    await until('e replaced abandoned waiter',()=>lab.snapshot().waiting===2);
    finish.get('a')();
    await until('FIFO head dispatched',()=>started.includes('c'));
    assert.equal(started[2],'c');
    assert.ok(!started.includes('e'));
    finish.get('b')();
    await until('next FIFO waiter dispatched',()=>started.includes('e'));
    for (const release of finish.values()) release();
    assert.deepEqual((await Promise.all([a,b,waiting,admitted])).map(value=>value.status),[200,200,200,200]);
    assert.deepEqual(started.slice(2),['c','e']);
    await until('all work released',()=>lab.snapshot().active===0);
    assert.deepEqual(lab.snapshot(),{admitted:5,rejected:1,abandonedWaiting:1,active:0,
      peakActive:2,peakWaiting:2,waiting:0});
  });
});

test('an active disconnect keeps its worker slot until the operation returns',async()=>{
  await demo(0,async({lab,started,finish,request})=>{
    const disconnect=new AbortController();
    const gone=request('a',disconnect.signal), companion=request('b');
    await until('both operations running',()=>started.length===2);
    disconnect.abort();
    await assert.rejects(gone,{name:'AbortError'});
    assert.equal((await request('c')).status,503);
    assert.equal(lab.snapshot().active,2);
    finish.get('a')();
    await until('actual operation finished',()=>lab.snapshot().active===1);
    const admitted=request('d');
    await until('next admitted',()=>started.includes('d'));
    finish.get('b')();
    finish.get('d')();
    assert.deepEqual((await Promise.all([companion,admitted])).map(value=>value.status),[200,200]);
    assert.equal(lab.snapshot().abandonedWaiting,0);
  });
});

test('bad resource configuration is rejected before opening a socket',async()=>{
  await assert.rejects(startAdmission({workers:0,waiting:2,work:()=>{}}),RangeError);
  await assert.rejects(startAdmission({workers:2,waiting:65,work:()=>{}}),RangeError);
});

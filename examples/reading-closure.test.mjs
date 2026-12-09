import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createReadingChannel,reading} from './reading-closure.mjs';

test('canonical numeric boundary avoids truthiness and string comparisons',()=>{
  assert.equal(reading('0'),0);
  assert.equal(reading(0),0);
  assert.equal(reading('10'),10);
  assert.equal(reading(9999),9999);
  assert.equal(Object.is(reading(-0),0),true);
  for(const raw of ['', ' ', '1\n', ' 2', '01','1e2','0x10','10000','-2',null,true,NaN,Infinity,1.2,[],{}]) {
    assert.throws(()=>reading(raw),RangeError);
  }
});

test('two closures own independent thresholds and copy caller state by value',async()=>{
  const channel=createReadingChannel();
  const original={threshold:'10',unused:{notes:'not captured'}};
  const a=[],b=[];
  const first=channel.watch(original,value=>a.push(value));
  const second=channel.watch({threshold:'20'},value=>b.push(value));
  original.threshold='1';
  assert.deepEqual(await channel.publish('2'),[]);
  await channel.publish('12');
  assert.deepEqual(a,[{reading:12,threshold:10}]);
  assert.deepEqual(b,[]);
  first.setThreshold('30');
  assert.throws(()=>first.setThreshold(' '),RangeError);
  await channel.publish(25);
  assert.deepEqual(a,[{reading:12,threshold:10}]);
  assert.deepEqual(b,[{reading:25,threshold:20}]);
  first.dispose();second.dispose();
  assert.equal(channel.subscriberCount(),0);
});

test('publication snapshots the threshold; disposing can still suppress an already queued callback',async()=>{
  const channel=createReadingChannel();
  const kept=[],gone=[];
  const alive=channel.watch({threshold:'5'},value=>kept.push(value));
  const retired=channel.watch({threshold:'5'},value=>gone.push(value));
  const pending=channel.publish(6);
  alive.setThreshold(9);
  retired.dispose();
  retired.dispose();
  assert.throws(()=>retired.setThreshold(1),/disposed/);
  assert.deepEqual(kept,[]);
  assert.deepEqual(await pending,[
    {status:'fulfilled',value:'delivered'},{status:'fulfilled',value:'disposed'},
  ]);
  assert.deepEqual(kept,[{reading:6,threshold:5}]);
  assert.deepEqual(gone,[]);
  assert.deepEqual(await channel.publish(8),[]);
  assert.equal(channel.subscriberCount(),1);
  alive.dispose();
});

test('one listener failure does not block another subscriber',async()=>{
  const channel=createReadingChannel();
  const error=new Error('synthetic listener failure');
  channel.watch({threshold:0},()=>{throw error;});
  const asyncError=new Error('synthetic rejected listener');
  channel.watch({threshold:0},async()=>{throw asyncError;});
  const calls=[];
  channel.watch({threshold:0},value=>calls.push(value));
  assert.deepEqual(await channel.publish('0'),[
    {status:'rejected',reason:error},{status:'rejected',reason:asyncError},
    {status:'fulfilled',value:'delivered'},
  ]);
  assert.deepEqual(calls,[{reading:0,threshold:0}]);
});
